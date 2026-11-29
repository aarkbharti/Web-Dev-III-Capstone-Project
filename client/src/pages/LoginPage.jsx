import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      if (redirectTo !== '/') {
        navigate(redirectTo, { replace: true });
      } else if (user.role === 'lot_manager') {
        navigate('/manage', { replace: true });
      } else if (user.role === 'admin') {
        navigate('/reports', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('password123');
    setError('');
  };

  return (
    <div className="container">
      <div className="panel panel-pad auth-wrap">
        <h1 className="page-title" style={{ marginBottom: 16 }}>
          Sign in
        </h1>

        <form className="form-stack" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field-label">Email</span>
            <input
              className="input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">Password</span>
            <input
              className="input"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          {error && <div className="error-banner">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>

          <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
            No account?{' '}
            <Link to="/register" style={{ color: 'var(--accent)', fontWeight: 500 }}>
              Create one
            </Link>
          </div>

          <div className="demo-bar">
            <span>Demo:</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fillDemo('driver@parkeasy.app')}
            >
              Driver
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fillDemo('manager@parkeasy.app')}
            >
              Manager
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fillDemo('admin@parkeasy.app')}
            >
              Admin
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
