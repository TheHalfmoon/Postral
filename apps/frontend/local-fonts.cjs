'use strict';

// The retained wallet kit imports a remote font even for password-only
// sign-in. Keep its component rules and use the local application font.
module.exports = () => ({
  postcssPlugin: 'postral-local-fonts',
  AtRule: {
    import(rule) {
      if (/^(?:url\(\s*)?['"]?https:\/\/fonts\.googleapis\.com\//i.test(rule.params)) {
        rule.remove();
      }
    },
  },
  Declaration(decl) {
    if (decl.prop === 'font-family' && /^['"]DM Sans['"](?:\s*,|$)/.test(decl.value)) {
      decl.value = 'inherit';
    }
  },
});
module.exports.postcss = true;
