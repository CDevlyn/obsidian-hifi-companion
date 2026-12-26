import esbuild from 'esbuild';
await esbuild.build({ entryPoints: ['src/main.ts'], outfile: 'main.js', bundle: true, format: 'cjs', target: 'es2021', external: ['obsidian'], charset: 'utf8', legalComments: 'none', logLevel: 'info' });
