// This workspace is pnpm-based. Discover all matching tests without a dependency on Nx.
export default {
  testEnvironment: 'node',
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/.next/', '/target/'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: { module: 'commonjs', esModuleInterop: true, target: 'ES2021', skipLibCheck: true } }],
  },
};
