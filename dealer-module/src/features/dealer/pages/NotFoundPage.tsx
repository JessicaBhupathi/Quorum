import { Link } from 'react-router-dom';
import { paths } from '../routes';

export function NotFoundPage() {
  return (
    <div className="d-auth__main">
      <h1>Page not found</h1>
      <p className="d-muted">This dealer page does not exist.</p>
      <Link to={paths.dashboard}>Go to your dashboard</Link>
    </div>
  );
}
