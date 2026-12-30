import { Link } from "react-router-dom";

// Simple 404 page.
export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center text-center p-8">
      <h1 className="text-3xl font-bold text-navy-900">404 — Page not found</h1>
      <p className="text-slate-600 mt-2">The page you requested does not exist.</p>
      <Link to="/" className="btn-secondary mt-6">
        Back to dashboard
      </Link>
    </div>
  );
}
