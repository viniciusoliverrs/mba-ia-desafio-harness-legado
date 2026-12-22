/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'G4',
      comment: 'Nada em api/src/http/ importa @prisma/client nem qualquer modulo de api/src/repositories/.',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: {
        path: '(^|/)@prisma/client(/|$)|^api/src/repositories/',
      },
    },
    {
      name: 'G6',
      comment: 'Nada em api/src/services/ importa express, multer ou qualquer modulo de api/src/http/, inclusive imports so de tipo.',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: {
        path: '(^|/)express(/|$)|(^|/)@types/express(/|$)|(^|/)multer(/|$)|(^|/)@types/multer(/|$)|^api/src/http/',
      },
    },
    {
      name: 'G7',
      comment: 'O pacote openai so e importado em api/src/integrations/.',
      severity: 'error',
      from: {
        path: '^api/src/',
        pathNot: '^api/src/integrations/',
      },
      to: {
        path: '(^|/)openai(/|$)',
      },
    },
    {
      name: 'G8',
      comment: 'Nada em web/ importa arquivos de api/, inclusive imports so de tipo.',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9',
      comment: 'Nenhum import circular em api/src/ nem em web/src/.',
      severity: 'error',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
    {
      name: 'G11',
      comment: 'Dominio puro: api/src/domain/ nao importa outras camadas nem bibliotecas de infraestrutura.',
      severity: 'error',
      from: { path: '^api/src/domain/' },
      to: {
        path: '^api/src/(http|services|repositories|integrations|jobs|config)/|(^|/)@prisma/client(/|$)|(^|/)express(/|$)|(^|/)@types/express(/|$)|(^|/)openai(/|$)',
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.d.ts', '.js', '.jsx', '.json'],
    },
  },
}
