// Keep detail lines readable in clients that only display the description.
export const specifics = ['Portion','Prep time','Ingredients','Allergens','Spice level'] as const;
export function splitDetails(text:string){
 const lines=text.split('\n');
 const values:Record<string,string>={};
 const start=lines.lastIndexOf('Dish details');
 if(start<0||start===lines.length-1)return {description:text,values};
 for(const line of lines.slice(start+1)){
 const key=specifics.find(k=>line.startsWith(k+' · '));
 if(!key||values[key])return {description:text,values:{} as Record<string,string>};
 values[key]=line.slice(key.length+3);
 }
 return {description:lines.slice(0,start).join('\n').trimEnd(),values};
}
export function joinDetails(description:string,values:Record<string,string>){
 const lines=specifics.filter(k=>values[k]?.trim()).map(k=>k+' · '+values[k].trim());
 return [description.trim(),...(lines.length?['Dish details',...lines]:[])].filter(Boolean).join('\n');
}
