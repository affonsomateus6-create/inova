import React from 'react';
const W = (n) => ({ children }) => React.createElement('div', { 'data-chart': n }, children);
const CH = (n) => ({ children, data }) => React.createElement('div', { 'data-chart': n, 'data-dados': Array.isArray(data) ? JSON.stringify(data) : undefined }, children);
export const BarChart=CH('BarChart'),Bar=W('Bar'),LineChart=CH('LineChart'),Line=W('Line'),XAxis=()=>null,YAxis=()=>null,ResponsiveContainer=W('RC'),Tooltip=()=>null,CartesianGrid=()=>null,Cell=()=>null;
