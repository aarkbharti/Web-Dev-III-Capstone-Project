import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'driver',
    defaultVehicleNumber: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await register(form);
      navigate(user.role === 'lot_manager' ? '/manage' : '/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container">
      <div className="panel panel-pad auth-wrap">
        <h1 className="page-title" style={{ marginBottom: 16 }}>
          Create account
        </h1>

        <form className="form-stack" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field-label">Full name</span>
            <input
              className="input"
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            />
          </label>

          <label className="field">
            <span className="field-label">Email</span>
            <input
              className="input"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            />
          </label>

          <label className="field">
            <span className="field-label">Password</span>
            <input
              className="input"
              type="password"
              required
              minLength={6}
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
            />
          </label>

          <div className="form-grid">
            <label className="field">
              <span className="field-label">Account role</span>
              <select
                className="select"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
              >
                <option value="driver">Driver</option>
                <option value="lot_manager">Lot Manager</option>
              </select>
            </label>

            <label className="field">
              <span className="field-label">Vehicle plate (optional)</span>
              <input
                className="input mono"
                type="text"
                placeholder="CA 7TRK 492"
                value={form.defaultVehicleNumber}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    defaultVehicleNumber: e.target.value.toUpperCase(),
                  }))
                }
              />
            </label>
          </div>

          {error && <div className="error-banner">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create account'}
          </button>

          <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
            Already registered?{' '}
            <Link to="/login" style={{ color: 'var(--accent)', fontWeight: 500 }}>
              Sign in
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
