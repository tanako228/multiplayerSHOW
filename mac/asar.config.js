// Настройки для сборки app.asar под Mac: как в package.json, но в другую папку и без mac/
const b = JSON.parse(JSON.stringify(require('../package.json').build));
b.directories = { output: 'mac/winbuild' };
b.files = [...b.files, '!mac/**'];
delete b.publish;
module.exports = b;
