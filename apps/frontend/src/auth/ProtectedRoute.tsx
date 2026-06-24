import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthContext.tsx";

export function ProtectedRoute() {
  const { token } = useAuth();
  return token ? <Outlet /> : <Navigate to="/login" replace />;
}
