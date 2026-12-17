import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.bin':'application/octet-stream'}
const root = path.resolve('public')
createServer(async(req,res)=>{
  try {
    let name = new URL(req.url,'http://localhost').pathname
    if (name.endsWith('/')) name += 'index.html'
    const file = path.resolve(root,'.'+name)
    if (!file.startsWith(root+path.sep)) throw Error('Forbidden')
    const data = await readFile(file)
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'text/plain','Cache-Control':'no-store'})
    res.end(data)
  } catch { res.writeHead(404); res.end() }
}).listen(4183,'127.0.0.1',()=>console.log('Listening on http://127.0.0.1:4183/'))
