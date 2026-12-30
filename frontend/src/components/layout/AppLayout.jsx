import React from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar.jsx";
import Navbar from "../Navbar.jsx";

// Application shell: sidebar + navbar + page content.
// On mobile the sidebar is a drawer controlled by the UI context.
export default function AppLayout() {
  return (
    <div className="min-h-screen">
      <Sidebar />
      <div className="md:pl-64">
        <Navbar />
        <main className="p-4 md:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}