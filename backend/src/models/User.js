import mongoose from "mongoose";

export const USER_ROLES = ["user", "analyst", "admin"];
export const USER_DEPARTMENTS = [
  "general",
  "engineering",
  "compliance",
  "security",
  "privacy",
  "ai-safety",
];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    // select: false ensures passwordHash is NEVER returned by normal queries.
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: "user",
      required: true,
    },
    department: {
      type: String,
      enum: USER_DEPARTMENTS,
      default: "general",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  {
    timestamps: true,
    // Ensure serialized JSON never exposes passwordHash or __v.
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ department: 1 });

export const User = mongoose.model("User", userSchema);
