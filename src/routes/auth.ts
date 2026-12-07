import express from 'express';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import passport from 'passport';
import {
  Profile,
  Strategy as SamlStrategy,
  VerifiedCallback
} from 'passport-saml';
import User from '../models/user';

const DISPLAY_NAME_ATTRIBUTE = 'urn:oid:2.16.840.1.113730.3.1.241';
const UID_ATTRIBUTE = 'urn:oid:0.9.2342.19200300.100.1.1';

export const authRoute = express.Router();

const idpCertificate = fs.readFileSync('shibboleth/itrust.pem', 'utf8');
const samlPrivateKey = fs.readFileSync('shibboleth/sp-key.pem', 'utf8');

function getJWT(user: Express.User): string {
  return jwt.sign(
    { netId: user.netId, _id: user._id },
    process.env.JWT_SECRET,
    { expiresIn: '10m' }
  );
}

declare module 'express-session' {
  interface SessionData {
    authContext?: {
      fromQR: boolean;
      eventKey?: string;
      returnTo?: string;
    };
  }
}

passport.use(
  new SamlStrategy(
    {
      callbackUrl: process.env.CALLBACK_URL,
      entryPoint:
        'https://shibboleth.illinois.edu/idp/profile/SAML2/Redirect/SSO',
      issuer: 'https://points-api.illinoiswcs.org/shibboleth',
      cert: idpCertificate,
      privateKey: samlPrivateKey,
      decryptionPvk: samlPrivateKey,
      identifierFormat: null,
      acceptedClockSkewMs: 300000
    },
    function (profile: Profile | null | undefined, done: VerifiedCallback) {
      if (profile != null) {
        const displayName = profile.attributes[DISPLAY_NAME_ATTRIBUTE];
        const netId = profile.attributes[UID_ATTRIBUTE];

        User.findOneAndUpdate(
          { netId: netId },
          { $set: { name: displayName } },
          { upsert: true, new: true },
          function (err, result) {
            if (err) return done(err);
            return done(null, {
              _id: result._id,
              netId: result.netId,
              role: result.role
            });
          }
        );
      }
    }
  )
);

passport.serializeUser(function (user, done) {
  process.nextTick(function () {
    done(null, { _id: user._id, netId: user.netId, role: user.role });
  });
});

passport.deserializeUser(function (user: Express.User, done) {
  process.nextTick(function () {
    return done(null, user);
  });
});

authRoute.get(
  '/login',
  (req, res, next) => {
    const fromQR = req.query.fromQR;
    const fromQA = req.query.fromQA;
    const returnTo = req.query.returnTo;

    if (fromQA) {
      req.query.RelayState = JSON.stringify({ fromQA, returnTo });
    } else if (fromQR) {
      const eventKey = req.query.eventKey;
      req.query.RelayState = JSON.stringify({ fromQR, eventKey, returnTo });
    } else {
      const token = req.query.token;
      req.query.RelayState = JSON.stringify({ fromQR, token, returnTo });
    }
    next();
  },
  passport.authenticate('saml')
);

authRoute.post(
  '/callback',
  express.urlencoded({ extended: false }),
  passport.authenticate('saml'),
  function (req, res) {
    const relayState = req.body.RelayState
      ? JSON.parse(req.body.RelayState)
      : null;

    // QA forum flow - issue JWT and redirect back to QA site
    if (relayState && relayState.fromQA === 'true') {
      const token = getJWT(req.user);
      return res.redirect(`${process.env.BASE_URL}/#/submitAnswer/${token}`);
    }

    // QR flow
    if (relayState && relayState.fromQR === 'true' && relayState.returnTo) {
      return res.redirect(`${process.env.BASE_URL}${relayState.returnTo}`);
    }

    // QA / token flow
    if (relayState && relayState.token && relayState.returnTo) {
      return res.redirect(`${process.env.BASE_URL}/#${relayState.returnTo}`);
    }

    // Default login
    return res.redirect(process.env.BASE_URL);
  }
);

authRoute.post('/logout', function (req, res, next) {
  req.logout(function (err) {
    if (err) return next(err);
    res.sendStatus(200);
  });
});

// Local-only login for testing without UIUC login.
// Only active when ENABLE_DEV_LOGIN=true is in your local .env. Never set this on the live server.
if (process.env.ENABLE_DEV_LOGIN === 'true') {
  authRoute.get('/dev-login', async (req, res, next) => {
    try {
      const netId = String(req.query.netId ?? '').trim();
      if (!netId) return res.status(400).send('netId is required');

      const user = await User.findOneAndUpdate(
        { netId },
        { $setOnInsert: { name: netId } },
        { upsert: true, new: true }
      );
      if (!user) return res.sendStatus(500);

      req.login({ _id: user._id, netId: user.netId, role: user.role }, (err) =>
        err ? next(err) : res.redirect(process.env.BASE_URL)
      );
    } catch (err) {
      next(err);
    }
  });
}
