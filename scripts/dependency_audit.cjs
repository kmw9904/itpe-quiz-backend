const fs=require("node:fs");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
for(const name of ["full","runtime","after"]){
 const a=read("/tmp/"+name+".json");
 if(!a.metadata||!a.vulnerabilities)throw Error("Audit response invalid "+name);
 console.log("AUDIT_"+name+" "+JSON.stringify(a.metadata.vulnerabilities));
 for(const [pkg,v] of Object.entries(a.vulnerabilities)){
  console.log("VULN_"+name+" "+JSON.stringify({pkg,severity:v.severity,direct:v.isDirect,via:v.via.map(x=>typeof x==="string"?x:{title:x.title,url:x.url,range:x.range}),range:v.range,fix:v.fixAvailable,nodes:v.nodes}));
 }
}
const a=read("/tmp/original-lock.json"),b=read("package-lock.json");
const changes=[];
for(const k of new Set([...Object.keys(a.packages),...Object.keys(b.packages)])){
 if(JSON.stringify(a.packages[k])!==JSON.stringify(b.packages[k]))changes.push([k,b.packages[k]??null]);
}
console.log("LOCK_CHANGE_COUNT "+changes.length);
console.log("PACKAGE_CHANGE "+JSON.stringify(read("/tmp/original-package.json"))+" => "+JSON.stringify(read("package.json")));
for(const [key,value] of changes)console.log("LOCK_PATCH "+JSON.stringify([key,value]));
