import React, { useState } from "react";
import { mockUsers } from "../../mock/mockData.js";
import { StatusBadge } from "../../components/StatusBadge.jsx";
import { DataTable } from "../../components/Table.jsx";
import { useAuth } from "../../context/AuthContext.jsx";

export default function UsersPage() {
  const { isAdmin } = useAuth();
  const [users, setUsers] = useState(mockUsers);
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    role: "viewer",
    department: "",
  });

  if (!isAdmin) {
    return (
      <div className="text-center p-10">
        <h1 className="text-2xl font-bold text-navy-900">Access Denied</h1>
        <p className="text-slate-500 mt-2">You do not have permission to access this page.</p>
      </div>
    );
  }

  const handleAdd = (e) => {
    e.preventDefault();
    if (!newUser.name || !newUser.email) return alert("Name and email are required.");
    setUsers([...users, { id: `u${Date.now()}`, ...newUser }]);
    setShowAddUser(false);
    setNewUser({ name: "", email: "", role: "viewer", department: "" });
  };

  const columns = [
    { key: "id", label: "ID" },
    { key: "name", label: "Name" },
    { key: "email", label: "Email" },
    { key: "role", label: "Role" },
    { key: "department", label: "Department" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">User Management</h1>
        <p className="text-slate-500 text-sm mt-1">
          Manage user accounts, roles, departments, and document permissions.
        </p>
      </div>

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold text-navy-900">Users</h2>
        <button
          onClick={() => setShowAddUser(true)}
          className="btn-primary text-sm"
        >
          Add User
        </button>
      </div>

      <DataTable
        headers={columns}
        rows={users}
        rowClickable={false}
        showStatus={false}
      />

      {/* Add user form */}
      <div className="card">
        <h2 className="font-semibold text-navy-900 mb-4">Add User</h2>
        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
            <input
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              className="input"
              placeholder="Alok Patel"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="input"
              placeholder="name@company.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="input"
            >
              <option>viewer</option>
              <option>analyst</option>
              <option>admin</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Department</label>
            <input
              value={newUser.department}
              onChange={(e) => setNewUser({ ...newUser, department: e.target.value })}
              className="input"
              placeholder="Security Engineering"
            />
          </div>
          <div className="md:col-span-4 flex gap-3">
            <button type="submit" className="btn-primary">Save User</button>
            <button type="button" onClick={() => setShowAddUser(false)} className="btn-secondary">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}