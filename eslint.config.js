import hooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const noNetwork = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'].map((name) => ({
  name,
  message: 'JobTrail makes no network requests.',
}));

export default tseslint.config(
  { ignores: ['dist', 'release', 'coverage', 'playwright-report', 'test-results'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': hooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-restricted-globals': ['error', ...noNetwork],
      // Text from job pages must always reach the screen as text.
      'no-restricted-syntax': [
        'error',
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'Page text is untrusted: render it as text.' },
        { selector: "MemberExpression[property.name=/^(innerHTML|outerHTML)$/]", message: 'Page text is untrusted: render it as text.' },
      ],
    },
  },
);
