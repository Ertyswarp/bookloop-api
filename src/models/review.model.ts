import {
  Schema,
  model,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";
import { jsonOptions } from "./json.js";
import { User } from "./user.model.js";

export interface IReview {
  loanId: Types.ObjectId;
  authorId: Types.ObjectId;
  targetId: Types.ObjectId;
  rating: number;
  comment: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ReviewDocument = HydratedDocument<IReview>;

export interface ReviewModel extends Model<IReview> {
  /** Note moyenne reçue par un utilisateur, ou null s'il n'a aucun avis. */
  averageFor(targetId: Types.ObjectId | string): Promise<number | null>;
}

const reviewSchema = new Schema<IReview, ReviewModel>(
  {
    loanId: { type: Schema.Types.ObjectId, ref: "Loan", required: true },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    targetId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: { validator: Number.isInteger, message: "rating must be an integer" },
    },
    comment: { type: String, trim: true, maxlength: 1000, default: null },
  },
  {
    timestamps: true,
    toJSON: jsonOptions(),
  }
);

// Un seul avis par prêt et par auteur.
reviewSchema.index({ loanId: 1, authorId: 1 }, { unique: true });

reviewSchema.virtual("author", { ref: "User", localField: "authorId", foreignField: "_id", justOne: true });
reviewSchema.virtual("target", { ref: "User", localField: "targetId", foreignField: "_id", justOne: true });

reviewSchema.static("averageFor", async function (targetId: Types.ObjectId | string) {
  const [result] = await this.aggregate<{ average: number }>([
    { $match: { targetId: new this.base.Types.ObjectId(String(targetId)) } },
    { $group: { _id: null, average: { $avg: "$rating" } } },
  ]);

  return result?.average ?? null;
});

// --- Middleware : après chaque avis, la note de fiabilité de la cible est recalculée. ---
reviewSchema.post("save", async function (review: ReviewDocument) {
  const average = await Review.averageFor(review.targetId);
  await User.updateOne({ _id: review.targetId }, { ratingAvg: average });
});

export const Review = model<IReview, ReviewModel>("Review", reviewSchema, "reviews");
