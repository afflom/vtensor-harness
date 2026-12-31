// The recurrent worker evaluates the prompt and each generated token
// except the terminal sample. An admitted output with no successor edge
// can consume the row without advancing it. Any unknown effect is a writer.
// Order only a closed set of requests. The worker still proves physical
// eligibility from the token coordinates, state position and logits.
export function rowAccess(){
  const order=new Set(),groups=new Map();
  const first=set=>set.values().next().value;
  return {order,
    add(entry){
      order.add(entry);
      if(!entry.key)return;
      let group=groups.get(entry.key);
      if(!group){
        group={members:new Set(),readers:new Set()};
        groups.set(entry.key,group);
      }
      group.members.add(entry);
      if(entry.job.units===1)group.readers.add(entry);
    },
    remove(entry){
      if(!order.delete(entry))return;
      const group=groups.get(entry.key);
      if(!group)return;
      group.members.delete(entry);
      group.readers.delete(entry);
      if(!group.members.size)groups.delete(entry.key);
    },
    first(live){
      const oldest=first(order);
      const group=groups.get(live)??groups.get(oldest?.key);
      if(!group)return oldest;
      return first(group.readers.size?group.readers:group.members);
    }
  };
}
