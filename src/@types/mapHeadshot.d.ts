import { Types } from 'mongoose';

declare global {
  interface MapHeadshot {
    _id: Types.ObjectId;
    notionPageId: string;
    contentType: string;
    data: Buffer;
    createdAt?: Date;
    updatedAt?: Date;
  }
}
