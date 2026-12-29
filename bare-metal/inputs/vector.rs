const VECTOR:usize=size_of::<u128>()/size_of::<f32>();
#[inline]
fn map_vector<const PROFILE:u64>(input:[f32;VECTOR],gate:[f32;VECTOR])->Result<[f32;VECTOR],BackendError>{
    match PROFILE {
    0=> {
        let s3: [f32;VECTOR]=core::array::from_fn(|i|[0f32;VECTOR][i]-input[i]);
        let s4: [f32;VECTOR]=core::array::from_fn(|i|s3[i]*[f32::from_bits(1069066811);VECTOR][i]);
        let s5: [f32;VECTOR]=core::array::from_fn(|i|s4[i]+[f32::from_bits(1262485504);VECTOR][i]);
        let s6: [f32;VECTOR]=core::array::from_fn(|i|s5[i]-[f32::from_bits(1262485504);VECTOR][i]);
        let s7: [f32;VECTOR]=core::array::from_fn(|i|s6[i]*[f32::from_bits(1060205056);VECTOR][i]);
        let s8: [f32;VECTOR]=core::array::from_fn(|i|s3[i]-s7[i]);
        let s9: [f32;VECTOR]=core::array::from_fn(|i|s6[i]*[f32::from_bits(901758606);VECTOR][i]);
        let s10: [f32;VECTOR]=core::array::from_fn(|i|s8[i]-s9[i]);
        let s11: [f32;VECTOR]=core::array::from_fn(|i|s10[i]*s10[i]);
        let s12: [f32;VECTOR]=core::array::from_fn(|i|[f32::from_bits(1007099920);VECTOR][i]*s10[i]);
        let s13: [f32;VECTOR]=core::array::from_fn(|i|s12[i]+[f32::from_bits(1026268951);VECTOR][i]);
        let s14: [f32;VECTOR]=core::array::from_fn(|i|s13[i]*s11[i]);
        let s15: [f32;VECTOR]=core::array::from_fn(|i|[f32::from_bits(1042984755);VECTOR][i]*s10[i]);
        let s16: [f32;VECTOR]=core::array::from_fn(|i|s15[i]+[f32::from_bits(1056964315);VECTOR][i]);
        let s17: [f32;VECTOR]=core::array::from_fn(|i|s14[i]+s16[i]);
        let s18: [f32;VECTOR]=core::array::from_fn(|i|s17[i]*s11[i]);
        let s19: [f32;VECTOR]=core::array::from_fn(|i|[f32::from_bits(1065353206);VECTOR][i]*s10[i]);
        let s20: [f32;VECTOR]=core::array::from_fn(|i|s18[i]+s19[i]);
        let mut s21=[0f32;VECTOR];
        for (lane,y) in s21.iter_mut().enumerate(){
            let vtensor_vector_swiglu::Adt0::C1(bits)=vtensor_vector_swiglu::run(0,18,u64::from(s5[lane].to_bits()),u64::from(s6[lane].to_bits()),u64::from([0f32;VECTOR][lane].to_bits()))
                .map_err(BackendError::overflow)? else { return Err(BackendError::InvalidTensor) };
            *y=f32::from_bits(bits as u32);
        }
        let s22: [f32;VECTOR]=core::array::from_fn(|i|s20[i]*s21[i]);
        let s23: [f32;VECTOR]=core::array::from_fn(|i|s22[i]+s21[i]);
        let mut s24=[0f32;VECTOR];
        for (lane,y) in s24.iter_mut().enumerate(){
            let vtensor_vector_swiglu::Adt0::C1(bits)=vtensor_vector_swiglu::run(0,21,u64::from(s5[lane].to_bits()),u64::from(s6[lane].to_bits()),u64::from([0f32;VECTOR][lane].to_bits()))
                .map_err(BackendError::overflow)? else { return Err(BackendError::InvalidTensor) };
            *y=f32::from_bits(bits as u32);
        }
        let s25: [f32;VECTOR]=core::array::from_fn(|i|s23[i]*s24[i]);
        let mut s26=[0f32;VECTOR];
        for (lane,y) in s26.iter_mut().enumerate(){
            let vtensor_vector_swiglu::Adt0::C1(bits)=vtensor_vector_swiglu::run(0,23,u64::from(s5[lane].to_bits()),u64::from(s6[lane].to_bits()),u64::from(s25[lane].to_bits()))
                .map_err(BackendError::overflow)? else { return Err(BackendError::InvalidTensor) };
            *y=f32::from_bits(bits as u32);
        }
        let s27: [f32;VECTOR]=core::array::from_fn(|i|[f32::from_bits(1065353216);VECTOR][i]+s26[i]);
        let s28: [f32;VECTOR]=core::array::from_fn(|i|input[i]/s27[i]);
        let s29: [f32;VECTOR]=core::array::from_fn(|i|s28[i]*gate[i]);
        Ok(s29)
    },
    1=> {
        let s3: [f32;VECTOR]=core::array::from_fn(|i|[0f32;VECTOR][i]-input[i]);
        let s4: [f32;VECTOR]=core::array::from_fn(|i|s3[i]*[f32::from_bits(1069066811);VECTOR][i]);
        let s5: [f32;VECTOR]=core::array::from_fn(|i|s4[i]+[f32::from_bits(1262485504);VECTOR][i]);
        let s6: [f32;VECTOR]=core::array::from_fn(|i|s5[i]-[f32::from_bits(1262485504);VECTOR][i]);
        let s7: [f32;VECTOR]=core::array::from_fn(|i|s6[i]*[f32::from_bits(1060205056);VECTOR][i]);
        let s8: [f32;VECTOR]=core::array::from_fn(|i|s3[i]-s7[i]);
        let s9: [f32;VECTOR]=core::array::from_fn(|i|s6[i]*[f32::from_bits(901758606);VECTOR][i]);
        let s10: [f32;VECTOR]=core::array::from_fn(|i|s8[i]-s9[i]);
        let s11: [f32;VECTOR]=core::array::from_fn(|i|s10[i]*s10[i]);
        let s12: [f32;VECTOR]=core::array::from_fn(|i|[f32::from_bits(1007099920);VECTOR][i]*s10[i]);
        let s13: [f32;VECTOR]=core::array::from_fn(|i|s12[i]+[f32::from_bits(1026268951);VECTOR][i]);
        let s14: [f32;VECTOR]=core::array::from_fn(|i|s13[i]*s11[i]);
        let s15: [f32;VECTOR]=core::array::from_fn(|i|[f32::from_bits(1042984755);VECTOR][i]*s10[i]);
        let s16: [f32;VECTOR]=core::array::from_fn(|i|s15[i]+[f32::from_bits(1056964315);VECTOR][i]);
        let s17: [f32;VECTOR]=core::array::from_fn(|i|s14[i]+s16[i]);
        let s18: [f32;VECTOR]=core::array::from_fn(|i|s17[i]*s11[i]);
        let s19: [f32;VECTOR]=core::array::from_fn(|i|[f32::from_bits(1065353206);VECTOR][i]*s10[i]);
        let s20: [f32;VECTOR]=core::array::from_fn(|i|s18[i]+s19[i]);
        let mut s21=[0f32;VECTOR];
        for (lane,y) in s21.iter_mut().enumerate(){
            let vtensor_vector_swiglu::Adt0::C1(bits)=vtensor_vector_swiglu::run(1,18,u64::from(s5[lane].to_bits()),u64::from(s6[lane].to_bits()),u64::from([0f32;VECTOR][lane].to_bits()))
                .map_err(BackendError::overflow)? else { return Err(BackendError::InvalidTensor) };
            *y=f32::from_bits(bits as u32);
        }
        let s22: [f32;VECTOR]=core::array::from_fn(|i|s20[i]*s21[i]);
        let s23: [f32;VECTOR]=core::array::from_fn(|i|s22[i]+s21[i]);
        let mut s24=[0f32;VECTOR];
        for (lane,y) in s24.iter_mut().enumerate(){
            let vtensor_vector_swiglu::Adt0::C1(bits)=vtensor_vector_swiglu::run(1,21,u64::from(s5[lane].to_bits()),u64::from(s6[lane].to_bits()),u64::from([0f32;VECTOR][lane].to_bits()))
                .map_err(BackendError::overflow)? else { return Err(BackendError::InvalidTensor) };
            *y=f32::from_bits(bits as u32);
        }
        let s25: [f32;VECTOR]=core::array::from_fn(|i|s23[i]*s24[i]);
        let mut s26=[0f32;VECTOR];
        for (lane,y) in s26.iter_mut().enumerate(){
            let vtensor_vector_swiglu::Adt0::C1(bits)=vtensor_vector_swiglu::run(1,23,u64::from(s5[lane].to_bits()),u64::from(s6[lane].to_bits()),u64::from(s25[lane].to_bits()))
                .map_err(BackendError::overflow)? else { return Err(BackendError::InvalidTensor) };
            *y=f32::from_bits(bits as u32);
        }
        let s27: [f32;VECTOR]=core::array::from_fn(|i|[f32::from_bits(1065353216);VECTOR][i]+s26[i]);
        let s28: [f32;VECTOR]=core::array::from_fn(|i|input[i]/s27[i]);
        Ok(s28)
    },
    _=>Err(BackendError::InvalidTensor),
    }
}
