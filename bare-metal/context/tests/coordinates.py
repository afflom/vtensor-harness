"""Lossless coordinates for one linked encoding, not an ISA law inferred from samples."""
import re
from control import require


class Coordinates:
    def __init__(self,machine):
        self.names={}
        for name,register in machine.decoder.registers.items():
            match=re.fullmatch(r'([a-z]+)([0-9]+)',name)
            if match:
                prefix,number=match.groups()
                self.names[prefix,register.offset,register.size]=number

    def sources(self,pc,fields,literals,operands):
        plan=[]
        residual=[]
        for field,value in zip(fields[:-1],literals,strict=True):
            register=re.search(r'\b([a-z]+)$',field)
            matches=[]
            if register:
                prefix=register[1]
                for i,(space,at,width) in enumerate(operands):
                    if space=='register' and self.names.get((prefix,at,width))==value:
                        matches.append(('register',i,prefix))
            elif field.endswith(('#','#-')) and re.fullmatch(r'0x[0-9a-f]+|0|[1-9][0-9]*',value):
                delta=int(value,0)*(-1 if field.endswith('-') else 1)
                for i,(space,at,width) in enumerate(operands):
                    if space=='ram' and at==pc+delta:
                        matches.append(('relative',i,value.startswith('0x')))
                    if space=='const' and (at==delta or at==delta+(1<<(width*8)) and delta<0):
                        matches.append(('signed' if at!=delta else 'absolute',i,value.startswith('0x')))
            # Aliases, lane counts, shifts, system operands and other encoding
            # choices with no direct transfer coordinate remain explicit.
            # Equality proves a compression for this occurrence only. Never
            # extrapolate a role to another instruction or choose among aliases.
            ref=matches[0] if len(matches)==1 else None
            if ref is None:
                residual.append(value)
            plan.append(ref)
        return tuple(plan),residual

    def resolve(self,pc,fields,plan,values,residual,slots):
        pending=iter(residual)
        operands=[(domain,int(value),width) for (domain,width),value in zip(slots,values,strict=True)]
        result=[]
        for field,ref in zip(fields[:-1],plan,strict=True):
            if ref is None:
                result.append(next(pending))
                continue
            kind,index,mode=ref
            domain,at,width=operands[index]
            if kind=='register':
                require(domain=='register','invalid register binding')
                value=self.names[mode,at,width]
            else:
                require((kind=='relative' and domain=='ram') or
                        (kind in ('absolute','signed') and domain=='const'),'invalid immediate')
                if kind=='relative':
                    at-=pc
                if kind=='signed':
                    at-=1<<(width*8)
                if field.endswith('-'):
                    at=-at
                require(at>=0,'incorrect immediate orientation')
                value=hex(at) if mode else str(at)
            result.append(value)
        derived,extra=self.sources(pc,fields,result,operands)
        require([list(r) if r else None for r in derived]==plan and extra==residual,
                'noncanonical encoding projection')
        return result
