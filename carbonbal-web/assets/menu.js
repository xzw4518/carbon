/* 信息架构：名称 / 顺序 / 层级 / 路由；page 为页面编码，与后端 PageCatalog 一致 */
window.MENU = [
  { type: 'page', name: '首页', path: '/home', icon: 'home', page: 'home' },
  { type: 'group', name: '企业管理', icon: 'building', children: [
    { name: '企业信息', path: '/enterprise/info', icon: 'contact', page: 'enterprise.info' },
    { name: '集团汇总', path: '/group/overview', icon: 'tree', page: 'group.overview' }] },
  { type: 'group', name: '预算管理', icon: 'wallet', children: [
    { name: '用能与碳排放预算管理', aliases: ['配额', '预算', '碳排放配额'], path: '/carbon-emission/quota/list', icon: 'ledger', page: 'quota.list' }] },
  { type: 'group', name: '产值管理', icon: 'package', children: [
    { name: '产品列表', path: '/carbon-product/product/list', icon: 'list', page: 'product.list' },
    { name: '产品产值', path: '/carbon-output/production-value/list', icon: 'trend', page: 'production.value' },
    { name: '生产总值', path: '/carbon-output/total-value/list', icon: 'chart', page: 'total.value' }] },
  { type: 'group', name: '碳排放核算', icon: 'calculator', children: [
    { name: '碳排放核算', path: '/carbon-computation/calculation-complete/list', icon: 'ledger', page: 'accounting.list' }] },
  { type: 'group', name: '碳足迹管理', icon: 'footprints', children: [
    { name: '碳足迹核算', path: '/carbon-footprint/product-footprint/list', icon: 'calculator', page: 'footprint.list' },
    { name: '碳足迹分析', path: '/carbon-footprint/product-footprint-analysis/index', icon: 'chart', page: 'footprint.analysis' },
    { name: '供应链碳管理', path: '/carbon-footprint/supplier-footprint/list', icon: 'truck', page: 'supplier.list' },
    { name: '供应链碳管理分析', path: '/carbon-footprint/supplier-footprint-analysis/index', icon: 'trend', page: 'supplier.analysis' }] },
  { type: 'group', name: '碳资产管理', icon: 'coins', children: [
    { name: '碳配额资产管理', path: '/carbon-asset/asset/list', icon: 'wallet', page: 'asset.list' },
    { name: '信用资产管理', path: '/carbon-asset/ccer/list', icon: 'badge', page: 'ccer.list' },
    { name: '交易管理', path: '/carbon-asset/trade/list', icon: 'arrows', page: 'trade.list' }] },
  { type: 'group', name: '碳核查支撑', icon: 'shield', children: [
    { name: '原始凭证管理', path: '/carbon-verify/evidence/list', icon: 'paperclip', page: 'evidence.list' },
    { name: '第三方报告管理', path: '/carbon-verify/report/list', icon: 'file', page: 'third.report' }] },
  { type: 'group', name: '报告查询', icon: 'file', children: [
    { name: '碳排放报告', path: '/carbon-report/calculation-report/query', icon: 'ledger', page: 'report.carbon' },
    { name: '产品碳足迹报告', path: '/carbon-report/product-footprint-report/query', icon: 'footprints', page: 'report.footprint' }] },
  { type: 'group', name: '能碳分析', icon: 'chart', children: [
    { name: '能耗查询', path: '/carbon-analysis/energy-consumption-query/index', icon: 'bolt', page: 'analysis.energy' },
    { name: '能源消费量和强度计算', path: '/carbon-report/energy-utilization-report/query', icon: 'gauge', page: 'report.energy' },
    { name: '能源消费分析与策略推荐', path: '/carbon-analysis/energy-strategy-recommend/index', icon: 'trend', page: 'analysis.strategy' },
    { name: '能效对标', path: '/carbon-analysis/energy-efficiency-benchmarking/index', icon: 'target', page: 'analysis.benchmark' },
    { name: '碳排放查询', path: '/carbon-analysis/energy-usage-management/index', icon: 'cloud', page: 'analysis.carbon' },
    { name: '碳配额核算', path: '/carbon-analysis/carbon-quota-calculation/index', icon: 'calculator', page: 'analysis.quota' },
    { name: '能流分析', path: '/carbon-analysis/energy-structure-analysis/index', icon: 'flow', page: 'analysis.flow' },
    { name: '能效平衡和优化', path: '/carbon-analysis/energy-balance/index', icon: 'scale', page: 'analysis.balance' }] },
  { type: 'group', name: '在线监测', icon: 'activity', children: [] },
  { type: 'group', name: '设备设施', icon: 'cpu', children: [
    { name: '设施管理', path: '/carbon-facility/facility/list', icon: 'factory', page: 'facility.list' },
    { name: '设备管理', path: '/carbon-facility/device/list', icon: 'gear', page: 'device.list' },
    { name: '设备数据', path: '/carbon-facility/device-data/list', icon: 'activity', page: 'device.data' }] },
  { type: 'group', name: '预警管理', icon: 'bell', children: [
    { name: '事件预警', path: '/common-warning/event/list', icon: 'alert', page: 'alert.event' },
    { name: '预警设置', path: '/common-warning/setting/list', icon: 'gear', page: 'alert.setting' },
    { name: '预警记录', path: '/common-warning/record/list', icon: 'clock', page: 'alert.record' }] },
  { type: 'group', name: '节能管理', icon: 'leaf', children: [
    { name: '节能改造项目', path: '/carbon-economize/renovation-project/list', icon: 'wrench', page: 'retrofit.list' },
    { name: '能源管理情况', path: '/carbon-economize/management-situation/list', icon: 'gauge', page: 'energy.mgmt' }] },
  { type: 'group', name: '系统管理', icon: 'gear', adminOnly: true, children: [
    { name: '账号管理', path: '/system/users', icon: 'user' },
    { name: '角色管理', path: '/system/roles', icon: 'shield' },
    { name: '租户信息', path: '/system/tenant', icon: 'building' },
    { name: '审计日志', path: '/system/audit', icon: 'ledger' }] },
  { type: 'group', name: '平台管理', icon: 'layers', platform: true, children: [
    { name: '平台概览', path: '/platform/overview', icon: 'grid' },
    { name: '租户管理', path: '/platform/tenants', icon: 'building' },
    { name: '平台审计', path: '/platform/audit', icon: 'ledger' }] },
];
