import { Link } from "react-router-dom";
import { usePageMeta } from "../lib/use-page-meta";

export function NotFound() {
  usePageMeta("Page not found", "This address has no page. Find a raise, try one yourself, or start from the home page.");
  return (
    <div className="container section-pad-tight stack-lg">
      <div className="stack-sm">
        <h1>Page not found</h1>
        <p className="lead">Nothing lives at this address. Check the link, or pick a place to go.</p>
      </div>
      <div className="row-wrap">
        <Link to="/raises" className="btn btn--primary">See all raises</Link>
        <Link to="/guest" className="btn btn--secondary">Try a raise</Link>
        <Link to="/" className="accent-link">Go to the home page</Link>
      </div>
    </div>
  );
}
