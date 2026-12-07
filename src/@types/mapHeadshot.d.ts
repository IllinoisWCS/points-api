import { Types } from 'mongoose';

declare global {
  interface MapHeadshot {
    _id: Types.ObjectId;
    notionPageId: string;
    contentType: string;
    data: Buffer;
    notionEditedAt: Date;
    createdAt?: Date;
    updatedAt?: Date;
  }
}
