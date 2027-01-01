// Packages on PyPI that exist only as source. Building one would run its code,
// so pip gets a stand-in wheel with the metadata read here by hand from the
// source distribution named by its hash. A version not listed stays an error.
export const SOURCE_ONLY = [
  {
    name: 'red-black-tree-mod',
    version: '1.22',
    sha256: '38e3652903a2bf96379c27c2082ca0b7b905158662dd7ef0c97f4fd93a9aa908',
    requires: [],
  },
];

// -> the wheel's file name, and the two files that pip reads from it.
export function standInWheel({ name, version, requires }) {
  const base = `${name.replace(/[-_.]+/g, '_')}-${version}`;
  const metadata = ['Metadata-Version: 2.1', `Name: ${name}`, `Version: ${version}`, ...requires.map((r) => `Requires-Dist: ${r}`), ''].join('\n');
  return {
    file: `${base}-py3-none-any.whl`,
    dir: `${base}.dist-info`,
    contents: { METADATA: metadata, WHEEL: 'Wheel-Version: 1.0\nGenerator: stand-in\nRoot-Is-Purelib: true\nTag: py3-none-any\n', RECORD: '' },
  };
}
