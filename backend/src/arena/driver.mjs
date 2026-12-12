import fs from 'node:fs'
const jobs = JSON.parse(fs.readFileSync(0,'utf8'))
const results = []
console.log = console.error
for (const [index, job] of jobs.entries()) {
  const folder = '/tmp/' + index
  fs.mkdirSync(folder)
  for (const file of ['service.ts','policy.ts','feature.ts']) {
    fs.writeFileSync(folder + '/' + file, job.files[file])
  }
  const {run} = await import(folder + '/service.ts')
  const {extend} = await import(folder + '/feature.ts')
  const row = []
  for (const item of job.inputs) {
    try {
      const value = await run(structuredClone(item))
      if (JSON.stringify(value) === undefined) throw Error('Expected a JSON result')
      const cell={value}
      try {
        cell.extra=await extend(item,structuredClone(value))
        if (JSON.stringify(cell.extra)===undefined) throw Error('No return value')
      }catch(error){delete cell.extra;cell.featureError=String(error).slice(0,240)}
      row.push(cell)
    } catch (error) {
      row.push({error: String(error).slice(0,300)})
    }
  }
  results.push(row)
}
process.stdout.write(JSON.stringify(results))
