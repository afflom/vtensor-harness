// GGUF chat template SHA256 50383841da44f207c2963a785171af043576cd160e905140878537cf72dd4e78
pub const OPEN:usize=248045;
pub const CLOSE:usize=248046;
pub const THINK:usize=248068;
pub const END_THINK:usize=248069;
pub const SYSTEM:&str="You are a coding assistant. Help the user write, understand, debug and test code. Follow the conventions of their project. State important assumptions and distinguish suggested tests from tests you ran.";
#[cfg(target_os="linux")]
pub const HEADER:usize=19333120;
#[cfg(target_os="linux")]
pub const VOLUME:[u8;32]=[245, 239, 117, 21, 242, 212, 104, 14, 114, 58, 253, 100, 2, 154, 81, 199, 192, 145, 248, 137, 125, 168, 197, 16, 88, 44, 161, 203, 132, 92, 186, 137];
