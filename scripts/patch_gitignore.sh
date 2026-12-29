#!/bin/bash

# Delete gitignore entry for the dist folder
sed -i "/^\/dist\/$/d" .gitignore

# Replace the /node_modules*/ entry in gitignore with the following
sed -i 's|/node_modules\*/|/node_modules/*\
!/node_modules/@fortawesome\
/node_modules/@fortawesome/*\
!/node_modules/@fortawesome/fontawesome-svg-core\
/node_modules/@fortawesome/fontawesome-svg-core/*\
!/node_modules/@fortawesome/fontawesome-svg-core/index.es.js\
!/node_modules/@fortawesome/free-solid-svg-icons\
/node_modules/@fortawesome/free-solid-svg-icons/*\
!/node_modules/@fortawesome/free-solid-svg-icons/index.es.js\
!/node_modules/bootstrap\
/node_modules/bootstrap/*\
!/node_modules/bootstrap/dist\
/node_modules/bootstrap/dist/*\
!/node_modules/bootstrap/dist/css\
/node_modules/bootstrap/dist/css/*\
!/node_modules/bootstrap/dist/css/bootstrap.min.*\
|' .gitignore
