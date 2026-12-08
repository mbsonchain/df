import {redirect} from 'react-router';

export function loader() {return redirect('/network/archive', {headers: {'Cache-Control': 'private, no-store'}});}
