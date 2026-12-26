#![no_std]
#![forbid(unsafe_code)]
//! Allocation-free execution for the admitted Verdant row profiles.
//! Hosts own slicing, routing and storage. A prepared block is immutable
//! and can be contracted with every activation that selected that address.
mod rows;
pub mod ops;
pub mod provider;
pub use rows::*;
