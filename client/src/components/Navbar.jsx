import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const { connected } = useSocket();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const roleLabel =
    user?.role === 'lot_manager'
      ? 'Manager'
      : user?.role === 'admin'
      ? 'Admin'
      : 'Driver';

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <div className="nav-left">
          <Link to="/" className="brand">
            <span className="brand-mark">P</span>
            <span>ParkEasy</span>
          </Link>

          <nav className="nav-links" aria-label="Primary">
            <NavLink
              to="/"
              end
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              Lots
            </NavLink>

            {isAuthenticated && (
              <NavLink
                to="/bookings"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                Bookings
              </NavLink>
            )}

            {(user?.role === 'lot_manager' || user?.role === 'admin') && (
              <>
                <NavLink
                  to="/manage"
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  Manage Lots
                </NavLink>
                <NavLink
                  to="/reports"
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  Reports
                </NavLink>
              </>
            )}

            {user?.role === 'admin' && (
              <NavLink
                to="/admin"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                Users
              </NavLink>
            )}
          </nav>
        </div>

        <div className="nav-right">
          <span
            className="live-pill"
            title={connected ? 'Live Socket.IO feed active' : 'Reconnecting live feed'}
          >
            <span className={`live-dot ${connected ? 'connected' : ''}`} />
            <span>{connected ? 'Live' : 'Offline'}</span>
          </span>

          {isAuthenticated ? (
            <>
              <div className="user-chip">
                <span className="user-name-text">{user.name}</span>
                <span className="role-tag">{roleLabel}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleLogout}
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-sm">
                Sign in
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
