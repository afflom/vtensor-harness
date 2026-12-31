macro_rules! mixture { ($host:ident,$p0:expr) => {{
let _v0 = $p0;
let (_v1,_v2) = ($host).project_routes(_v0);
let (_v3,_v4) = ($host).select_experts(_v1);
let _v5 = ($host).selected_products(_v0,_v3,_v4);
let _v6 = ($host).shared_products(_v0);
let _v7 = ($host).combine_experts(_v5,_v6,_v2);
_v7
}}; }
