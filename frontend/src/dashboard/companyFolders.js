import { LOCO_MANUFACTURING_PLANTS } from './locoManufacturingData.js'
import { AVIORA_CONSTRUCTION_PROJECTS } from './avioraPortfolioData.js'

const units = ['bu120','bu125','bu140','bu150','bu180','bu190','bu220','warehouse']
const sites = new Map([
  ['aviora', AVIORA_CONSTRUCTION_PROJECTS],
  ['harland', units.map(id => ({id, name:id === 'warehouse' ? 'Warehouse' : id.toUpperCase()}))],
  ['loco', LOCO_MANUFACTURING_PLANTS],
])
export function companyFolders(slug) {
  const list = sites.get(slug)
  return list ? [{id:'shared', name:'Shared'}, ...list] : []
}
