import { getPayload } from 'payload';
import config from './payload.config';
import { accountProvisioning, roles } from './policy';

const [operation, email, role] = process.argv.slice(2);
const context = { [accountProvisioning]: true };
if (!email || !['grant', 'revoke'].includes(operation)) throw new Error('Use account -- grant <email> <role> or account -- revoke <email>');
const grantedRole = roles.find((candidate) => candidate === role);
if (operation === 'grant' && !grantedRole) throw new Error('Choose editor, publisher or operator');

// Read from stdin so passwords aren't command-line arguments or in pod env.
let password = '';
if (operation === 'grant') {
  for await (const chunk of process.stdin) password += String(chunk);
  password = password.replace(/\r?\n$/, '');
  if (password.length < 20) throw new Error('Password must be at least 20 characters');
}

const payload = await getPayload({ config });
try {
  const { docs: [existing] } = await payload.find({ collection: 'staff', where: { email: { equals: email.toLowerCase() } }, limit: 1 });
  if (operation === 'grant' && grantedRole) {
    // Remove old sessions (including credentials from before a role change).
    if (existing) await payload.update({ collection: 'staff', id: existing.id, context, data: { role: grantedRole, password, sessions: [] } });
    else await payload.create({ collection: 'staff', context, data: { email, role: grantedRole, password } });
  } else if (existing) {
    await payload.delete({ collection: 'staff', id: existing.id });
  }
} finally {
  await payload.destroy();
}
