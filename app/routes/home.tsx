import {useEffect} from 'react';
import {useLocation, useNavigate} from 'react-router';
import Home from './_index';

export {meta} from './_index';

// A cached 308 from / to /home would loop with a reverse HTTP redirect.
// Render the same page for old bookmarks and replace the URL in the router.
export default function LegacyHome() {
  const {search, hash} = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({pathname: '/', search, hash}, {replace: true, preventScrollReset: true});
  }, [navigate, search, hash]);
  return <Home />;
}
