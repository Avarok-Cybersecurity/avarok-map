// Commits this tool makes are public, and so are the addresses in them: GitHub
// keeps the commits of every pull request, also of a closed one. Pure checks;
// the script asks git for the addresses.
export const AUTHOR = { name: 'Thomas Braun', email: '38082993+tbraun96@users.noreply.github.com' };

const NOREPLY = /^(?:[^@\s]+@users\.noreply\.github\.com|noreply@github\.com)$/;

// Set for every git command, these win over each configuration file.
export function identity({ name, email } = AUTHOR) {
  if (!NOREPLY.test(email)) throw new Error('the author needs a noreply address');
  return { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email };
}

// `log`: one line "<commit> <author address> <committer address>" for each
// commit to push. The message names the commit and never the address.
export function refuseOtherAddresses(log) {
  const lines = log.split('\n').filter((line) => line !== '');
  if (lines.length === 0) throw new Error('no commit to push');
  for (const line of lines) {
    const [commit, ...addresses] = line.split(' ');
    if (addresses.length !== 2 || !addresses.every((a) => NOREPLY.test(a))) throw new Error(`commit ${commit} has an address that is not a noreply address: not pushed`);
  }
}
