"""Lossless positional correspondence. Equality compresses one binding only."""
import re
from control import WORD, require
from encoding import realize, schema, select


class Coordinates:
    def __init__(self,machine):
        self.names={}
        for name,register in machine.decoder.registers.items():
            match=re.fullmatch(r'[a-z]+([0-9]+)',name)
            if match:
                self.names.setdefault((register.offset,register.size),set()).add(int(match[1]))

    def value(self,pc,operand,mode,width):
        space,at,size=operand
        if mode=='register' and space=='register':
            names=self.names.get((at,size))
            if names and len(names)==1:
                return next(iter(names))
        elif mode=='displacement' and space=='ram' and (at-pc)%WORD==0:
            delta=(at-pc)//WORD
            if -(1<<(width-1))<=delta<1<<(width-1):
                return delta% (1<<width)
        elif mode=='literal' and space=='const':
            return at
        return None

    def sources(self,pc,word,operands):
        rule,vector=select(word)
        plan=[]
        residual=[]
        for (name,_,width,_),value in zip(rule.fields,rule.project(word),strict=True):
            matches=[]
            if name.startswith(('R','V')):
                modes=('register',)
            elif name.startswith('imm'):
                modes=('literal','displacement')
            else:
                modes=()
            for mode in modes:
                for i,operand in enumerate(operands):
                    if self.value(pc,operand,mode,width)==value:
                        matches.append((mode,i))
            ref=matches[0] if len(matches)==1 else None
            if ref is None:
                residual.append(value)
            plan.append(ref)
        return schema(rule,vector),tuple(plan),residual

    def resolve(self,pc,definition,plan,values,residual,slots):
        operands=[(domain,int(value),width) for (domain,width),value in zip(slots,values,strict=True)]
        fields=definition[3]
        require(len(plan)==len(fields) and plan.count(None)==len(residual),'wrong field arity')
        pending=iter(residual)
        args=[]
        for (_,_,width,_),ref in zip(fields,plan,strict=True):
            if ref is None:
                value=next(pending)
            else:
                mode,index=ref
                require(type(index) is int and 0<=index<len(operands),'invalid coordinate')
                value=self.value(pc,operands[index],mode,width)
            require(type(value) is int,'invalid field value')
            args.append(value)
        word=realize(definition,tuple(args))
        require(self.sources(pc,word,operands)==(definition,plan,residual),
                'noncanonical encoding projection')
        return word
