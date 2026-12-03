import { currentUser } from '../../../lib/server/auth';

const noStore = { 'Cache-Control': 'no-store' };

export async function GET() {
  const user = await currentUser();
  return Response.json(
    { user: user && { name: user.fullName, email: user.email, displayName: user.displayName } },
    { headers: noStore },
  );
}
