import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { DataTable } from "../../components/Table.jsx";
import { LoadingSpinner, ErrorMessage } from "../../components/LoadingUtils.jsx";
import { adminApi, getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../context/AuthContext.jsx";

export default function UsersPage() {
  const { isAdmin, user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState(null);

  const loadUsers = async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await adminApi.listUsers();
      setUsers(data.users || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [isAdmin]);

  const handleToggleActive = async (targetUser) => {
    setUpdatingId(targetUser.id);
    setError("");
    try {
      await adminApi.updateUser(targetUser.id, { isActive: !targetUser.isActive });
      await loadUsers();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRoleChange = async (targetUser, newRole) => {
    setUpdatingId(targetUser.id);
    setError("");
    try {
      await adminApi.updateUser(targetUser.id, { role: newRole });
      await loadUsers();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="card text-center p-10">
        <h1 className="text-2xl font-bold text-navy-900">Access Denied</h1>
        <p className="text-slate-500 mt-2">
          You do not have permission to access user management.
        </p>
      </div>
    );
  }

  const columns = [
    { key: "name", label: "Name" },
    { key: "email", label: "Email" },
    { key: "department", label: "Department" },
    {
      key: "role",
      label: "Role",
      render: (val, row) => (
        <select
          value={val}
          disabled={updatingId === row.id || row.id === currentUser?.id}
          onChange={(e) => handleRoleChange(row, e.target.value)}
          className="input py-1 px-2 text-xs w-28"
        >
          <option value="user">user</option>
          <option value="analyst">analyst</option>
          <option value="admin">admin</option>
        </select>
      ),
    },
    {
      key: "isActive",
      label: "Status",
      render: (val, row) => (
        <button
          type="button"
          disabled={updatingId === row.id || row.id === currentUser?.id}
          onClick={() => handleToggleActive(row)}
          className={`text-xs font-medium px-2.5 py-1 rounded-full ${
            val
              ? "bg-teal-100 text-teal-800 hover:bg-teal-200"
              : "bg-red-100 text-red-800 hover:bg-red-200"
          } disabled:opacity-50`}
        >
          {val ? "Active" : "Inactive"}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">User Management</h1>
          <p className="text-slate-500 text-sm mt-1">
            Manage registered accounts, roles, and active status. Data is loaded directly from MongoDB via Express.
          </p>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          className="btn-secondary text-sm flex items-center gap-2"
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {error && <ErrorMessage message={error} />}

      {loading ? (
        <LoadingSpinner text="Loading users..." />
      ) : (
        <div className="card">
          <DataTable
            headers={columns}
            rows={users}
            rowClickable={false}
            showStatus={false}
          />
        </div>
      )}
    </div>
  );
}
