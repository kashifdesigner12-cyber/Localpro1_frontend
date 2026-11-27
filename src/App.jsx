import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";

import api, { clearStoredAuth, getAuthToken } from "./services/api";
import Login from "./pages/auth/Login";
import ProtectedRoute from "./routes/ProtectedRoute";
import MainLayout from "./components/layout/MainLayout";

import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminTasks from "./pages/admin/AdminTasks";
import AdminUsers from "./pages/admin/Users";
import AdminAttendance from "./pages/admin/Attendance";
import AttendanceReports from "./pages/admin/AttendanceReports";
import AdminLeaves from "./pages/admin/AdminLeaves";
import AdminProfile from "./pages/admin/Profile";
import AdminSettings from "./pages/admin/Settings";
import ChatPage from "./pages/chat/ChatPage";

import UserDashboard from "./pages/user/UserDashboard";
import UserTasks from "./pages/user/UserTasks";
import UserAttendance from "./pages/user/UserAttendance";
import UserLeaves from "./pages/user/UserLeaves";
import UserProfile from "./pages/user/UserProfile";
import UserSettings from "./pages/user/UserSettings";

const USER_CACHE_KEY = "localpro_user";

function getDashboardPath(user) {
  return user?.role === "user" ? "/user/dashboard" : "/admin/dashboard";
}

function readCachedUser() {
  if (typeof window === "undefined") return null;
  try {
    const cached = window.localStorage.getItem(USER_CACHE_KEY);
    return cached ? JSON.parse(cached) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(userData) {
  if (typeof window === "undefined") return;
  try {
    if (userData) {
      window.localStorage.setItem(USER_CACHE_KEY, JSON.stringify(userData));
    } else {
      window.localStorage.removeItem(USER_CACHE_KEY);
    }
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

function RoleRoutes({ user, loading, onLogout, setUser }) {
  if (loading && !user) {
    return null;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const isUser = user?.role === "user";
  const isAdminRole = ["admin", "manager"].includes(user?.role);

  if (!isUser && !isAdminRole) {
    return <Navigate to="/login" replace />;
  }

  return (
    <ProtectedRoute
      user={user}
      loading={false}
      allowedRoles={isUser ? ["user"] : ["admin", "manager"]}
    >
      <Routes>
        {isUser ? (
          <Route
            path="/user"
            element={<MainLayout user={user} role="user" onLogout={onLogout} />}
          >
            <Route index element={<Navigate to="/user/dashboard" replace />} />
            <Route
              path="dashboard"
              element={<UserDashboard user={user} onLogout={onLogout} />}
            />
            <Route path="tasks" element={<UserTasks />} />
            <Route path="chat" element={<ChatPage user={user} />} />
            <Route path="attendance" element={<UserAttendance />} />
            <Route path="leaves" element={<UserLeaves />} />
            <Route
              path="profile"
              element={<UserProfile user={user} onUserUpdate={setUser} />}
            />
            <Route path="settings" element={<UserSettings />} />
          </Route>
        ) : (
          <Route
            path="/admin"
            element={
              <MainLayout user={user} role={user.role} onLogout={onLogout} />
            }
          >
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route
              path="dashboard"
              element={<AdminDashboard user={user} onLogout={onLogout} />}
            />
            <Route path="tasks" element={<AdminTasks />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="attendance" element={<AdminAttendance />} />
            <Route path="attendance-reports" element={<AttendanceReports />} />
            <Route path="leaves" element={<AdminLeaves />} />
            <Route path="chat" element={<ChatPage user={user} />} />
            <Route
              path="profile"
              element={<AdminProfile user={user} onUserUpdate={setUser} />}
            />
            <Route path="settings" element={<AdminSettings />} />
          </Route>
        )}

        <Route
          path="*"
          element={<Navigate to={getDashboardPath(user)} replace />}
        />
      </Routes>
    </ProtectedRoute>
  );
}

export default function App() {
  const [user, setUser] = useState(() => readCachedUser());
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const updateUserState = useCallback((nextUser) => {
    if (
      nextUser &&
      ["admin", "manager", "user"].includes(nextUser.role)
    ) {
      setUser(nextUser);
      writeCachedUser(nextUser);
    } else {
      setUser(null);
      writeCachedUser(null);
    }
  }, []);

  useEffect(() => {
    if (!user?._id && !user?.id) return;

    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }

    const backendUrl = api.defaults.baseURL
      ? api.defaults.baseURL.replace(/\/api$/, "")
      : "http://localhost:5000";

    const token = getAuthToken();

    const socket = io(backendUrl, {
      withCredentials: true,
      transports: ["websocket", "polling"],
      auth: token ? { token } : undefined,
    });

    socket.on("notification:new", (notification) => {
      if (!notification) return;

      if ("Notification" in window && Notification.permission === "granted") {
        try {
          const notifTitle = notification.title || "LocalPro Notification";
          const notifBody = notification.message || "You have a new update.";

          const browserNotification = new Notification(notifTitle, {
            body: notifBody,
            icon: "/favicon.ico",
            tag: `localpro-${notification._id || Date.now()}`,
          });

          browserNotification.onclick = () => {
            window.focus();

            if (notification.link) {
              navigate(notification.link);
            }

            browserNotification.close();
          };
        } catch (err) {
          console.error("Browser notification error:", err);
        }
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [user?._id, user?.id, navigate]);

  const verifySession = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get("/auth/me");
      const authenticatedUser = response.data?.user;

      if (
        authenticatedUser &&
        ["admin", "manager", "user"].includes(authenticatedUser.role)
      ) {
        updateUserState(authenticatedUser);
      } else {
        clearStoredAuth();
        updateUserState(null);
      }
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        clearStoredAuth();
        updateUserState(null);
      }
      // Network/5xx errors keep cached user so temporary connectivity blips don't kick valid sessions
    } finally {
      setLoading(false);
    }
  }, [updateUserState]);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  const handleLogin = useCallback(
    (authenticatedUser) => {
      updateUserState(authenticatedUser);
      if (
        authenticatedUser &&
        ["admin", "manager", "user"].includes(authenticatedUser.role)
      ) {
        navigate(getDashboardPath(authenticatedUser), { replace: true });
      }
    },
    [navigate, updateUserState],
  );

  const handleLogout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch (error) {
      console.error("Logout request failed:", error.message);
    } finally {
      clearStoredAuth();
      updateUserState(null);
      navigate("/login", { replace: true });
    }
  }, [navigate, updateUserState]);

  return (
    <Routes>
      <Route
        path="/login"
        element={
          user ? (
            <Navigate to={getDashboardPath(user)} replace />
          ) : (
            <Login onLogin={handleLogin} />
          )
        }
      />

      <Route
        path="/*"
        element={
          <RoleRoutes
            user={user}
            loading={loading}
            onLogout={handleLogout}
            setUser={updateUserState}
          />
        }
      />
    </Routes>
  );
}