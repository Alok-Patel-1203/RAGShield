# MongoDB Setup Guide (Local & Atlas)

RAGShield supports both **Local MongoDB** and **MongoDB Atlas** (cloud). No Docker is required.

## Option 1: Local MongoDB

1. Install **MongoDB Community Server** for Windows.
2. Make sure the MongoDB Windows service is running.
3. In `backend/.env`, set:
   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017/ragshield
   ```
4. Verify connectivity by starting the backend (`npm run dev`) and opening:
   `http://localhost:5000/api/health`

## Option 2: MongoDB Atlas (Free Tier)

1. Create a free cluster at https://www.mongodb.com/atlas.
2. Under **Database Access**, create a database user with read/write access to the `ragshield` database only (least privilege).
3. Under **Network Access**, allow your current IP address (avoid `0.0.0.0/0` in production).
4. Click **Connect** → **Drivers** → copy the Node.js connection string.
5. In `backend/.env`, set:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-url>/ragshield?retryWrites=true&w=majority
   ```
6. Never commit `backend/.env` to Git. Keep only placeholders in `backend/.env.example`.

## Bootstrapping the First Administrator

Public registration (`POST /api/auth/register`) **always** creates an ordinary user (`role: "user"`, `department: "general"`).

To create your initial admin account safely:

1. Fill in `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (at least 12 characters), and `ADMIN_DEPARTMENT` in `backend/.env`.
2. Run:
   ```powershell
   cd backend
   npm run seed:admin
   ```
3. You can remove `ADMIN_PASSWORD` from `backend/.env` after the script completes.
