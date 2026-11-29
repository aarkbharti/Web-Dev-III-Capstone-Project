import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, roles }) {
  const { user, loading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="container">
        <div className="panel empty-state">Checking session...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="container">
        <div className="panel panel-pad">
          <div className="error-banner">
            Access denied. This page requires {roles.join(' or ')} permissions.
          </div>
        </div>
      </div>
    );
  }

  return children;
}
