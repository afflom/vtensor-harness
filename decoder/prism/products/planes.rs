#![no_std]
#![allow(unused_parens)]
pub fn apply_planes(data: &mut [f32], width:usize, weights:&[f32])->Option<()> {
    let d=weights.len();
    if width==0 || d==0 || d>width || d%2!=0 || data.len()%width!=0 {return None;}
    let h=d/2;
    for row in data.chunks_exact_mut(width){
        for j in 0..h {
            let (a,b,c,s)=(row[j],row[j+h],weights[j],weights[j+h]);
            row[j]=((a*c)-(b*s));
            row[j+h]=((a*s)+(b*c));
        }
    }
    Some(())
}
