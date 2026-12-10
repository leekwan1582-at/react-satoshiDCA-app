/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Avoid circular dependencies across client and server modules.',
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: 'server-routes-no-direct-data-or-db',
      severity: 'error',
      comment: '3-tier rule: Express routes must call services, never data/ or config/db.js directly.',
      from: {
        path: '^server/routes/',
      },
      to: {
        path: '^server/(data|config/db\\.js)',
      },
    },
    {
      name: 'server-data-no-services-or-routes',
      severity: 'error',
      comment: '3-tier rule: Data layer (The Vault) must not depend on services or routes.',
      from: {
        path: '^server/data/',
      },
      to: {
        path: '^server/(services|routes)/',
      },
    },
    {
      name: 'server-services-no-routes',
      severity: 'error',
      comment: '3-tier rule: Service layer (The Brain) must not depend on HTTP routes.',
      from: {
        path: '^server/services/',
      },
      to: {
        path: '^server/routes/',
      },
    },
    {
      name: 'client-components-no-pages',
      severity: 'error',
      comment: 'One-way React hierarchy: reusable components must not import pages.',
      from: {
        path: '^client/src/components/',
      },
      to: {
        path: '^client/src/pages/',
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
};
