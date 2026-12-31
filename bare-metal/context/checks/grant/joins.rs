impl Program {
const fn class(self)->PacketClass {match self{Self::U0=>dispatch::packet(0),Self::U8=>dispatch::packet(8),Self::U12=>dispatch::packet(12),Self::U13=>dispatch::packet(13),Self::U14=>dispatch::packet(14),Self::U18=>dispatch::packet(18),Self::U21=>dispatch::packet(21),Self::U30=>dispatch::packet(30),}}
const fn correction(self)->bool{matches!(self,Self::U12|Self::U13)}
fn execute(self,projection:projection::Projection<'_>,src:&[&Key])->Vec<V>{match self{
Self::U0=>projection.contract::<packed::K0>(src,Key::dense_view),
Self::U8=>projection.contract::<packed::K8>(src,Key::eight_view),
Self::U12=>projection.contract::<packed::K12>(src,Key::grouped_view),
Self::U13=>projection.contract::<packed::K13>(src,Key::grouped_view),
Self::U14=>projection.contract::<packed::K14>(src,Key::grouped_view),
Self::U18=>projection.contract::<packed::K18>(src,Key::grouped_view),
Self::U21=>projection.contract::<packed::K21>(src,Key::grouped_view),
Self::U30=>projection.contract::<packed::K30>(src,Key::dense_view),
}}
fn partial(self,projection:projection::Projection<'_>,src:&[&[packed::Bound<'_>]])->Vec<V>{match self{
Self::U12=>projection.packed::<packed::P12<'_>>(src),
Self::U13=>projection.packed::<packed::P13<'_>>(src),
_=>panic!("unbound shared correction"),}}
}
