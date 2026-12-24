const { writeFileSync } = require('node:fs');
const { generateVAPIDKeys } = require('web-push');
try {
  writeFileSync('.vault-push.key', JSON.stringify(generateVAPIDKeys()), {mode:0o600,flag:'wx'});
  console.log('Created private local Web Push keys.');
} catch(error) {
  if(error.code!=='EEXIST')throw error;
  console.log('Existing keys preserved.');
}
