'use strict';
module.exports=function runtimeMode(mode){
 if(!['shared','full','minimal'].includes(mode))throw Error('Runtime must be shared, full or minimal');
 return mode;
};
