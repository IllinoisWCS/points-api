import { Schema, model } from 'mongoose';

const MapHeadshotSchema = new Schema<MapHeadshot>(
  {
    notionPageId: { type: String, required: true, unique: true },
    contentType: { type: String, required: true },
    data: { type: Buffer, required: true },
    notionEditedAt: { type: Date, required: true }
  },
  { timestamps: true }
);

export default model<MapHeadshot>('MapHeadshot', MapHeadshotSchema);
