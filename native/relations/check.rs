mod spans;
use spans::{Layout, Plan, Selection};

#[test]
fn physical_layout_never_changes_logical_order() {
    for stride in [[2, 6, 12], [2, 8, 20], [4, 2, 12], [0, 2, 8], [2, 6, 32]] {
        let source = Layout {
            shape: [3, 2, 4],
            stride,
        };
        let plan = Plan::resolve(source, 128, 2, None, 24).unwrap();
        let actual = plan.spans().flat_map(|s| s.step_by(2)).collect::<Vec<_>>();
        let reference = (0..24)
            .map(|n| n % 3 * stride[0] + n / 3 % 2 * stride[1] + n / 6 * stride[2])
            .collect::<Vec<_>>();
        assert_eq!(actual, reference);
        if stride == [2, 6, 12] {
            assert_eq!(plan.width(), 24);
        }
    }
}

#[test]
fn indexed_planes_share_a_definition_and_keep_independent_coordinates() {
    let source = Layout {
        shape: [5, 4, 2, 3],
        stride: [2, 20, 80, 200],
    };
    let layout = Layout {
        shape: [3, 2, 3, 1],
        stride: [6, 18, 36, 0],
    };
    let mut indices = [0_u8; 108];
    let mut reference = vec![];
    for k in 0..3 {
        for j in 0..2 {
            for i in 0..3 {
                let id = (i * i + k + j) % 4;
                let start = k * 200 + j * 80 + id * 20;
                reference.push(start..start + 10);
                let offset = 36 * k + 18 * j + 6 * i;
                indices[offset..offset + 4].copy_from_slice(&(id as i32).to_ne_bytes());
            }
        }
    }
    let select = |bytes| {
        Plan::resolve(
            source,
            550,
            2,
            Some(Selection {
                layout,
                indices: bytes,
            }),
            90,
        )
    };
    assert_eq!(
        select(&indices).unwrap().spans().collect::<Vec<_>>(),
        reference
    );
    assert!(select(&indices[..105]).is_none());
    for id in [-1_i32, 4, i32::MAX] {
        let mut invalid = indices;
        invalid[102..106].copy_from_slice(&id.to_ne_bytes());
        assert!(Plan::resolve(
            source,
            550,
            2,
            Some(Selection {
                layout,
                indices: &invalid
            }),
            90
        )
        .is_none());
    }
}

#[test]
fn refuse_unproven_extents_and_domains() {
    let shape = [2, 3, 4];
    for stride in [[2, 4, usize::MAX], [usize::MAX, 0, 0]] {
        assert!(Plan::resolve(Layout { shape, stride }, usize::MAX, 2, None, 24).is_none());
    }
    let source = Layout {
        shape,
        stride: [2, 4, 12],
    };
    assert!(Plan::resolve(source, 47, 2, None, 24).is_none());
    assert!(Plan::resolve(source, 48, 2, None, 23).is_none());
    let wrong = Selection {
        layout: Layout {
            shape: [4, 3, 1],
            stride: [4, 16, 0],
        },
        indices: &[0; 48],
    };
    assert!(Plan::resolve(source, 48, 2, Some(wrong), 24).is_none());
    let empty = Layout {
        shape: [0, 1],
        stride: [0, 0],
    };
    assert!(Plan::resolve(empty, 0, 2, None, 0).is_none());
}
