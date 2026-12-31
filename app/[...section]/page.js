import {cookies} from 'next/headers';
import {notFound,redirect} from 'next/navigation';
import Home from '../page';
import {routes,staffPaths} from '../navigation';
import {lookup} from '../auth';
export const dynamic='force-dynamic';
export default async function Section({params}) {
  const {section}=await params;
  const path='/'+section.join('/');
  if (!Object.values(routes).includes(path)) notFound();
  const jar=await cookies();
  const s=await lookup(jar.get('olympus_session')?.value);
  if (s?.role==='member' && staffPaths.includes(path)) redirect('/');
  return <Home/>;
}
