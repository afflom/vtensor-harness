  (func $prism_compact_xxs (;8412;) (type 13) (param i32 i32 i32 i32 i32 i32 i32 i32)
    (local i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 v128 v128 f32 f32 f32)
    global.get 0
    i32.const 1104
    i32.sub
    local.tee 9
    global.set 0
    local.get 9
    local.get 1
    i32.store offset=8
    local.get 9
    local.get 4
    i32.store offset=12
    block ;; label = @1
      block ;; label = @2
        block ;; label = @3
          block ;; label = @4
            local.get 4
            i32.const 292
            i32.eq
            if ;; label = @5
              local.get 5
              i32.const 2
              i32.shl
              local.set 12
              i32.const 0
              local.set 4
              block ;; label = @6
                loop ;; label = @7
                  local.get 4
                  local.get 12
                  i32.eq
                  br_if 1 (;@6;)
                  local.get 3
                  local.get 4
                  i32.add
                  local.get 4
                  i32.const 4
                  i32.add
                  local.set 4
                  i32.load8_u
                  i32.const 3
                  i32.and
                  i32.eqz
                  br_if 0 (;@7;)
                end
                i32.const 2732392
                i32.const 77
                i32.const 2732544
                call $core::panicking::panic
                unreachable
              end
              local.get 9
              i32.const 98
              i32.store offset=320
              local.get 1
              i32.const 98
              i32.ne
              br_if 1 (;@4;)
              local.get 0
              i32.eqz
              br_if 2 (;@3;)
              local.get 0
              i32.const 255
              i32.and
              br_if 2 (;@3;)
              local.get 0
              i32.const 8
              i32.shr_u
              i32.const 98
              i32.mul
              local.set 17
              block ;; label = @6
                block ;; label = @7
                  local.get 5
                  i32.const 1
                  i32.eq
                  if ;; label = @8
                    local.get 7
                    i32.eqz
                    br_if 7 (;@1;)
                    i32.const 0
                    local.set 12
                    i32.const 66
                    local.set 13
                    i32.const 4
                    local.set 14
                    i32.const 0
                    local.set 4
                    local.get 2
                    local.set 5
                    loop ;; label = @9
                      local.get 5
                      i32.load8_u offset=1
                      i32.const 10
                      i32.shl
                      local.get 5
                      i32.load8_u
                      i32.const 2
                      i32.shl
                      i32.or
                      f32.load offset=2379548
                      local.tee 29
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 4
                      i32.const 1
                      i32.add
                      local.get 17
                      i32.const 98
                      i32.sub
                      local.set 17
                      local.get 5
                      i32.const 98
                      i32.add
                      local.set 5
                      local.get 3
                      i32.load
                      local.tee 0
                      local.get 14
                      i32.add
                      local.set 11
                      local.get 0
                      local.get 4
                      i32.const 292
                      i32.mul
                      i32.add
                      f32.load
                      local.set 30
                      v128.const i32x4 0x00000000 0x00000000 0x00000000 0x00000000
                      local.set 26
                      i32.const 0
                      local.set 0
                      local.get 13
                      local.set 1
                      local.get 12
                      local.set 7
                      loop ;; label = @10
                        local.get 0
                        local.get 11
                        i32.add
                        local.tee 10
                        i32.const 8
                        i32.add
                        v128.load8x8_s align=1
                        local.get 1
                        local.get 2
                        i32.add
                        i32.load align=1
                        local.tee 15
                        i32.const 7
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757040
                        local.tee 8
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 2
                        local.get 7
                        i32.add
                        local.tee 4
                        i32.load8_u offset=5
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 4
                        i32.load8_u offset=4
                        i32.const 6
                        i32.shl
                        local.get 8
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 15
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757040
                        local.tee 8
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 4
                        i32.load8_u offset=3
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 4
                        i32.load8_u offset=2
                        i32.const 6
                        i32.shl
                        local.get 8
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        v128.load32_zero offset=2658076
                        v128.load32_lane 1
                        local.tee 27
                        v128.load32_lane 2
                        v128.load32_lane 3
                        i16x8.extend_high_i8x16_s
                        i16x8.mul
                        local.get 10
                        v128.load8x8_s align=1
                        local.get 27
                        i16x8.extend_low_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 10
                        i32.const 16
                        i32.add
                        v128.load8x8_s align=1
                        local.get 15
                        i32.const 14
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757040
                        local.tee 8
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 4
                        i32.load8_u offset=7
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 4
                        i32.load8_u offset=6
                        i32.const 6
                        i32.shl
                        local.get 8
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        v128.load32_zero offset=2658076
                        v128.load32_lane 1
                        local.tee 27
                        i16x8.extend_low_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 10
                        i32.const 24
                        i32.add
                        v128.load8x8_s align=1
                        local.get 15
                        i32.const 21
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757040
                        local.tee 10
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 4
                        i32.load8_u offset=9
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 4
                        i32.load8_u offset=8
                        i32.const 6
                        i32.shl
                        local.get 10
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 27
                        v128.load32_lane 2
                        v128.load32_lane 3
                        i16x8.extend_high_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 15
                        i32.const 27
                        i32.shr_u
                        i32.const 1
                        i32.or
                        i16x8.splat
                        i32x4.dot_i16x8_s
                        local.get 26
                        i32x4.add
                        local.set 26
                        local.get 1
                        i32.const 4
                        i32.add
                        local.set 1
                        local.get 7
                        i32.const 8
                        i32.add
                        local.set 7
                        local.get 0
                        i32.const 32
                        i32.add
                        local.tee 0
                        i32.const 256
                        i32.ne
                        br_if 0 (;@10;)
                      end
                      local.get 29
                      local.get 30
                      f32.mul
                      local.get 26
                      i32x4.extract_lane 0
                      local.get 26
                      i32x4.extract_lane 1
                      i32.add
                      local.get 26
                      i32x4.extract_lane 2
                      i32.add
                      local.get 26
                      i32x4.extract_lane 3
                      i32.add
                      f32.convert_i32_s
                      f32.mul
                      local.get 28
                      f32.add
                      local.set 28
                      local.get 13
                      i32.const 98
                      i32.add
                      local.set 13
                      local.get 12
                      i32.const 98
                      i32.add
                      local.set 12
                      local.get 14
                      i32.const 292
                      i32.add
                      local.set 14
                      local.set 4
                      local.get 17
                      i32.const 98
                      i32.ge_u
                      br_if 0 (;@9;)
                    end
                    local.get 28
                    f32.const 0x1p-2 (;=0.25;)
                    f32.mul
                    local.tee 28
                    i32.reinterpret_f32
                    i32.const 2147483647
                    i32.and
                    i32.const 2139095039
                    i32.gt_u
                    br_if 2 (;@6;)
                    local.get 6
                    local.get 28
                    f32.store
                    br 1 (;@7;)
                  end
                  local.get 5
                  i32.eqz
                  br_if 5 (;@2;)
                  local.get 7
                  i32.eqz
                  br_if 5 (;@2;)
                  local.get 7
                  i32.const 2
                  i32.shl
                  local.set 23
                  local.get 7
                  i32.const 304
                  i32.mul
                  local.set 24
                  loop ;; label = @8
                    i32.const 0
                    local.set 13
                    local.get 9
                    i32.const 16
                    i32.add
                    i32.const 0
                    i32.const 304
                    memory.fill
                    local.get 5
                    i32.const 76
                    local.get 5
                    local.get 5
                    i32.const 76
                    i32.ge_u
                    select
                    local.tee 21
                    i32.sub
                    local.set 5
                    local.get 3
                    local.get 21
                    i32.const 2
                    i32.shl
                    local.tee 22
                    i32.add
                    i32.const 66
                    local.set 14
                    i32.const 0
                    local.set 19
                    i32.const 0
                    local.set 4
                    local.get 2
                    local.set 12
                    local.get 17
                    local.set 7
                    loop ;; label = @9
                      local.get 12
                      i32.load8_u offset=1
                      i32.const 10
                      i32.shl
                      local.get 12
                      i32.load8_u
                      i32.const 2
                      i32.shl
                      i32.or
                      f32.load offset=2379548
                      local.tee 28
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 4
                      i32.const 1
                      i32.add
                      local.get 7
                      i32.const 98
                      i32.sub
                      local.set 7
                      local.get 12
                      i32.const 98
                      i32.add
                      local.set 12
                      i32.const 0
                      local.set 10
                      local.get 14
                      local.set 0
                      local.get 13
                      local.set 1
                      loop ;; label = @10
                        local.get 9
                        i32.const 720
                        i32.add
                        local.tee 25
                        local.get 10
                        i32.add
                        local.tee 16
                        local.get 0
                        local.get 2
                        i32.add
                        i32.load align=1
                        local.tee 8
                        i32.const 27
                        i32.shr_u
                        i32.const 1
                        i32.or
                        i16x8.splat
                        v128.store offset=32
                        local.get 16
                        local.get 8
                        i32.const 7
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757040
                        local.tee 20
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 1
                        local.get 2
                        i32.add
                        local.tee 11
                        i32.load8_u offset=5
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 11
                        i32.load8_u offset=4
                        i32.const 6
                        i32.shl
                        local.get 20
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 8
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757040
                        local.tee 20
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.load8_u offset=3
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 11
                        i32.load8_u offset=2
                        i32.const 6
                        i32.shl
                        local.get 20
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        v128.load32_zero offset=2658076
                        v128.load32_lane 1
                        v128.load32_lane 2
                        v128.load32_lane 3
                        v128.store
                        local.get 16
                        local.get 8
                        i32.const 21
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757040
                        local.tee 16
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.load8_u offset=9
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 11
                        i32.load8_u offset=8
                        i32.const 6
                        i32.shl
                        local.get 16
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 8
                        i32.const 14
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757040
                        local.tee 8
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.load8_u offset=7
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658076
                        i32.add
                        local.get 11
                        i32.load8_u offset=6
                        i32.const 6
                        i32.shl
                        local.get 8
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        v128.load32_zero offset=2658076
                        v128.load32_lane 1
                        v128.load32_lane 2
                        v128.load32_lane 3
                        v128.store offset=16
                        local.get 0
                        i32.const 4
                        i32.add
                        local.set 0
                        local.get 1
                        i32.const 8
                        i32.add
                        local.set 1
                        local.get 10
                        i32.const 48
                        i32.add
                        local.tee 10
                        i32.const 384
                        i32.ne
                        br_if 0 (;@10;)
                      end
                      local.get 9
                      i32.const 320
                      i32.add
                      local.get 25
                      i32.const 384
                      memory.copy
                      local.get 9
                      local.get 28
                      f32.store offset=704
                      i32.const 0
                      local.set 1
                      local.get 4
                      i32.const 292
                      i32.mul
                      local.set 11
                      loop ;; label = @10
                        local.get 3
                        local.get 1
                        i32.const 2
                        i32.shl
                        local.tee 8
                        i32.add
                        i32.load
                        local.tee 0
                        local.get 11
                        i32.add
                        f32.load
                        local.set 29
                        local.get 0
                        local.get 19
                        i32.add
                        local.set 16
                        v128.const i32x4 0x00000000 0x00000000 0x00000000 0x00000000
                        local.set 26
                        i32.const -256
                        local.set 10
                        local.get 9
                        i32.const 320
                        i32.add
                        local.set 4
                        loop ;; label = @11
                          local.get 10
                          local.get 16
                          i32.add
                          local.tee 0
                          i32.const 268
                          i32.add
                          v128.load8x8_s align=1
                          local.get 4
                          v128.load
                          local.tee 27
                          i16x8.extend_high_i8x16_s
                          i16x8.mul
                          local.get 0
                          i32.const 260
                          i32.add
                          v128.load8x8_s align=1
                          local.get 27
                          i16x8.extend_low_i8x16_s
                          i16x8.mul
                          i16x8.add
                          local.get 0
                          i32.const 276
                          i32.add
                          v128.load8x8_s align=1
                          local.get 4
                          v128.load offset=16
                          local.tee 27
                          i16x8.extend_low_i8x16_s
                          i16x8.mul
                          i16x8.add
                          local.get 0
                          i32.const 284
                          i32.add
                          v128.load8x8_s align=1
                          local.get 27
                          i16x8.extend_high_i8x16_s
                          i16x8.mul
                          i16x8.add
                          local.get 4
                          v128.load offset=32
                          i32x4.dot_i16x8_s
                          local.get 26
                          i32x4.add
                          local.set 26
                          local.get 4
                          i32.const 48
                          i32.add
                          local.set 4
                          local.get 10
                          i32.const 32
                          i32.add
                          local.tee 10
                          br_if 0 (;@11;)
                        end
                        local.get 8
                        local.get 9
                        i32.const 16
                        i32.add
                        local.tee 8
                        i32.add
                        local.tee 0
                        local.get 28
                        local.get 29
                        f32.mul
                        local.get 26
                        i32x4.extract_lane 0
                        local.get 26
                        i32x4.extract_lane 1
                        i32.add
                        local.get 26
                        i32x4.extract_lane 2
                        i32.add
                        local.get 26
                        i32x4.extract_lane 3
                        i32.add
                        f32.convert_i32_s
                        f32.mul
                        local.get 0
                        f32.load
                        f32.add
                        f32.store
                        local.get 1
                        i32.const 1
                        i32.add
                        local.tee 1
                        local.get 21
                        i32.ne
                        br_if 0 (;@10;)
                      end
                      local.get 19
                      i32.const 292
                      i32.add
                      local.set 19
                      local.get 14
                      i32.const 98
                      i32.add
                      local.set 14
                      local.get 13
                      i32.const 98
                      i32.add
                      local.set 13
                      local.set 4
                      local.get 7
                      i32.const 98
                      i32.ge_u
                      br_if 0 (;@9;)
                    end
                    local.get 8
                    local.set 4
                    local.get 6
                    local.set 0
                    loop ;; label = @9
                      local.get 4
                      f32.load
                      f32.const 0x1p-2 (;=0.25;)
                      f32.mul
                      local.tee 28
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 0
                      local.get 28
                      f32.store
                      local.get 0
                      local.get 23
                      i32.add
                      local.set 0
                      local.get 4
                      i32.const 4
                      i32.add
                      local.set 4
                      local.get 22
                      i32.const 4
                      i32.sub
                      local.tee 22
                      br_if 0 (;@9;)
                    end
                    local.get 6
                    local.get 24
                    i32.add
                    local.set 6
                    local.set 3
                    local.get 5
                    br_if 0 (;@8;)
                  end
                end
                local.get 9
                i32.const 1104
                i32.add
                global.set 0
                return
              end
              unreachable
            end
            local.get 9
            i32.const 12
            i32.add
            i32.const 2732388
            i32.const 2732544
            call $"core::panicking::assert_failed::<usize, usi...>"
            unreachable
          end
          local.get 9
          i32.const 8
          i32.add
          local.get 9
          i32.const 320
          i32.add
          i32.const 2732544
          call $"core::panicking::assert_failed::<usize, usi...>"
          unreachable
        end
        i32.const 2732488
        i32.const 56
        i32.const 2732544
        call $core::panicking::panic
        unreachable
      end
      i32.const 753840
      i32.const 50
      i32.const 753892
      call $core::panicking::panic
      unreachable
    end
    i32.const 753840
    i32.const 50
    i32.const 753892
    call $core::panicking::panic
    unreachable
  )
  (func $prism_compact_s (;8413;) (type 13) (param i32 i32 i32 i32 i32 i32 i32 i32)
    (local i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 v128 v128 f32 f32 f32)
    global.get 0
    i32.const 1104
    i32.sub
    local.tee 8
    global.set 0
    local.get 8
    local.get 1
    i32.store offset=8
    local.get 8
    local.get 4
    i32.store offset=12
    block ;; label = @1
      block ;; label = @2
        block ;; label = @3
          block ;; label = @4
            local.get 4
            i32.const 292
            i32.eq
            if ;; label = @5
              local.get 5
              i32.const 2
              i32.shl
              local.set 11
              i32.const 0
              local.set 4
              block ;; label = @6
                loop ;; label = @7
                  local.get 4
                  local.get 11
                  i32.eq
                  br_if 1 (;@6;)
                  local.get 3
                  local.get 4
                  i32.add
                  local.get 4
                  i32.const 4
                  i32.add
                  local.set 4
                  i32.load8_u
                  i32.const 3
                  i32.and
                  i32.eqz
                  br_if 0 (;@7;)
                end
                i32.const 2732392
                i32.const 77
                i32.const 2732472
                call $core::panicking::panic
                unreachable
              end
              local.get 8
              i32.const 110
              i32.store offset=320
              local.get 1
              i32.const 110
              i32.ne
              br_if 1 (;@4;)
              local.get 0
              i32.eqz
              br_if 2 (;@3;)
              local.get 0
              i32.const 255
              i32.and
              br_if 2 (;@3;)
              local.get 0
              i32.const 8
              i32.shr_u
              i32.const 110
              i32.mul
              local.set 22
              block ;; label = @6
                block ;; label = @7
                  local.get 5
                  i32.const 1
                  i32.eq
                  if ;; label = @8
                    local.get 7
                    i32.eqz
                    br_if 7 (;@1;)
                    i32.const 0
                    local.set 11
                    i32.const 74
                    local.set 12
                    i32.const 66
                    local.set 18
                    i32.const 4
                    local.set 13
                    i32.const 0
                    local.set 0
                    local.get 2
                    local.set 4
                    loop ;; label = @9
                      local.get 4
                      i32.load8_u offset=1
                      i32.const 10
                      i32.shl
                      local.get 4
                      i32.load8_u
                      i32.const 2
                      i32.shl
                      i32.or
                      f32.load offset=2379548
                      local.tee 31
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 0
                      i32.const 1
                      i32.add
                      local.get 22
                      i32.const 110
                      i32.sub
                      local.set 22
                      local.get 4
                      i32.const 110
                      i32.add
                      local.set 5
                      local.get 4
                      i32.const 106
                      i32.add
                      local.set 9
                      local.get 3
                      i32.load
                      local.tee 4
                      local.get 13
                      i32.add
                      local.set 14
                      local.get 4
                      local.get 0
                      i32.const 292
                      i32.mul
                      i32.add
                      f32.load
                      local.set 32
                      v128.const i32x4 0x00000000 0x00000000 0x00000000 0x00000000
                      local.set 28
                      i32.const 0
                      local.set 7
                      local.get 18
                      local.set 4
                      local.get 12
                      local.set 15
                      local.get 11
                      local.set 19
                      i32.const 0
                      local.set 0
                      loop ;; label = @10
                        local.get 7
                        local.get 14
                        i32.add
                        local.tee 21
                        i32.const 8
                        i32.add
                        v128.load8x8_s align=1
                        local.get 2
                        local.get 15
                        i32.add
                        i32.load align=1
                        local.tee 10
                        i32.const 10
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 2
                        local.get 4
                        i32.add
                        i32.load8_u
                        local.tee 16
                        i32.const 11
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 2
                        local.get 19
                        i32.add
                        local.tee 17
                        i32.load8_u offset=5
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 10
                        i32.const 6
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 16
                        i32.const 12
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 17
                        i32.load8_u offset=4
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 10
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 16
                        i32.const 13
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 17
                        i32.load8_u offset=3
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 16
                        i32.const 1
                        i32.and
                        i32.const 14
                        i32.shl
                        local.get 17
                        i32.load8_u offset=2
                        i32.const 6
                        i32.shl
                        i32.or
                        local.get 10
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        i32.const 2674460
                        i32.add
                        v128.load32_zero
                        v128.load32_lane 1
                        local.tee 29
                        v128.load32_lane 2
                        v128.load32_lane 3
                        i16x8.extend_high_i8x16_s
                        i16x8.mul
                        local.get 21
                        v128.load8x8_s align=1
                        local.get 29
                        i16x8.extend_low_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 21
                        i32.const 16
                        i32.add
                        v128.load8x8_s align=1
                        local.get 10
                        i32.const 18
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 16
                        i32.const 9
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 17
                        i32.load8_u offset=7
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 10
                        i32.const 14
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 16
                        i32.const 10
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 17
                        i32.load8_u offset=6
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        v128.load32_zero
                        v128.load32_lane 1
                        local.tee 29
                        i16x8.extend_low_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 21
                        i32.const 24
                        i32.add
                        v128.load8x8_s align=1
                        local.get 10
                        i32.const 26
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 16
                        i32.const 7
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 17
                        i32.load8_u offset=9
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 10
                        i32.const 22
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 16
                        i32.const 8
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 17
                        i32.load8_u offset=8
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 29
                        v128.load32_lane 2
                        v128.load32_lane 3
                        i16x8.extend_high_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 9
                        local.get 0
                        i32.const 1
                        i32.shr_u
                        i32.add
                        i32.load8_u
                        local.get 0
                        i32.const 2
                        i32.shl
                        i32.const 4
                        i32.and
                        i32.shr_u
                        i32.const 1
                        i32.shl
                        i32.const 30
                        i32.and
                        i32.const 1
                        i32.or
                        i16x8.splat
                        i32x4.dot_i16x8_s
                        local.get 28
                        i32x4.add
                        local.set 28
                        local.get 4
                        i32.const 1
                        i32.add
                        local.set 4
                        local.get 15
                        i32.const 4
                        i32.add
                        local.set 15
                        local.get 19
                        i32.const 8
                        i32.add
                        local.set 19
                        local.get 0
                        i32.const 1
                        i32.add
                        local.set 0
                        local.get 7
                        i32.const 32
                        i32.add
                        local.tee 7
                        i32.const 256
                        i32.ne
                        br_if 0 (;@10;)
                      end
                      local.get 31
                      local.get 32
                      f32.mul
                      local.get 28
                      i32x4.extract_lane 0
                      local.get 28
                      i32x4.extract_lane 1
                      i32.add
                      local.get 28
                      i32x4.extract_lane 2
                      i32.add
                      local.get 28
                      i32x4.extract_lane 3
                      i32.add
                      f32.convert_i32_s
                      f32.mul
                      local.get 30
                      f32.add
                      local.set 30
                      local.get 18
                      i32.const 110
                      i32.add
                      local.set 18
                      local.get 12
                      i32.const 110
                      i32.add
                      local.set 12
                      local.get 11
                      i32.const 110
                      i32.add
                      local.set 11
                      local.get 13
                      i32.const 292
                      i32.add
                      local.set 13
                      local.set 0
                      local.get 5
                      local.set 4
                      local.get 22
                      i32.const 110
                      i32.ge_u
                      br_if 0 (;@9;)
                    end
                    local.get 30
                    i32.reinterpret_f32
                    i32.const 2147483647
                    i32.and
                    i32.const 2139095039
                    i32.gt_u
                    br_if 2 (;@6;)
                    local.get 6
                    local.get 30
                    f32.store
                    br 1 (;@7;)
                  end
                  local.get 5
                  i32.eqz
                  br_if 5 (;@2;)
                  local.get 7
                  i32.eqz
                  br_if 5 (;@2;)
                  local.get 7
                  i32.const 2
                  i32.shl
                  local.set 25
                  local.get 7
                  i32.const 304
                  i32.mul
                  local.set 26
                  loop ;; label = @8
                    i32.const 0
                    local.set 11
                    local.get 8
                    i32.const 16
                    i32.add
                    i32.const 0
                    i32.const 304
                    memory.fill
                    local.get 5
                    i32.const 76
                    local.get 5
                    local.get 5
                    i32.const 76
                    i32.ge_u
                    select
                    local.tee 23
                    i32.sub
                    local.set 5
                    local.get 3
                    local.get 23
                    i32.const 2
                    i32.shl
                    local.tee 24
                    i32.add
                    i32.const 74
                    local.set 12
                    i32.const 66
                    local.set 18
                    i32.const 0
                    local.set 19
                    i32.const 0
                    local.set 13
                    local.get 2
                    local.set 4
                    local.get 22
                    local.set 10
                    loop ;; label = @9
                      local.get 4
                      i32.load8_u offset=1
                      i32.const 10
                      i32.shl
                      local.get 4
                      i32.load8_u
                      i32.const 2
                      i32.shl
                      i32.or
                      f32.load offset=2379548
                      local.tee 30
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 13
                      i32.const 1
                      i32.add
                      local.get 10
                      i32.const 110
                      i32.sub
                      local.set 10
                      local.get 4
                      i32.const 110
                      i32.add
                      local.set 21
                      local.get 4
                      i32.const 106
                      i32.add
                      local.set 27
                      i32.const 0
                      local.set 1
                      local.get 8
                      i32.const 720
                      i32.add
                      local.set 0
                      local.get 18
                      local.set 7
                      local.get 12
                      local.set 4
                      local.get 11
                      local.set 15
                      loop ;; label = @10
                        local.get 0
                        local.get 27
                        local.get 1
                        i32.const 1
                        i32.shr_u
                        i32.add
                        i32.load8_u
                        local.get 1
                        i32.const 2
                        i32.shl
                        i32.const 4
                        i32.and
                        i32.shr_u
                        i32.const 1
                        i32.shl
                        i32.const 30
                        i32.and
                        i32.const 1
                        i32.or
                        i16x8.splat
                        v128.store offset=32
                        local.get 0
                        local.get 2
                        local.get 4
                        i32.add
                        i32.load align=1
                        local.tee 9
                        i32.const 26
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 2
                        local.get 7
                        i32.add
                        i32.load8_u
                        local.tee 14
                        i32.const 7
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 2
                        local.get 15
                        i32.add
                        local.tee 20
                        i32.load8_u offset=9
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 9
                        i32.const 22
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 14
                        i32.const 8
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 20
                        i32.load8_u offset=8
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 9
                        i32.const 18
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 14
                        i32.const 9
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 20
                        i32.load8_u offset=7
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 9
                        i32.const 14
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 14
                        i32.const 10
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 20
                        i32.load8_u offset=6
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        v128.load32_zero
                        v128.load32_lane 1
                        v128.load32_lane 2
                        v128.load32_lane 3
                        v128.store offset=16
                        local.get 0
                        local.get 9
                        i32.const 10
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 14
                        i32.const 11
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 20
                        i32.load8_u offset=5
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 9
                        i32.const 6
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 14
                        i32.const 12
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 20
                        i32.load8_u offset=4
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 9
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 14
                        i32.const 13
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 20
                        i32.load8_u offset=3
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674460
                        i32.add
                        local.get 14
                        i32.const 1
                        i32.and
                        i32.const 14
                        i32.shl
                        local.get 20
                        i32.load8_u offset=2
                        i32.const 6
                        i32.shl
                        i32.or
                        local.get 9
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        i32.const 2674460
                        i32.add
                        v128.load32_zero
                        v128.load32_lane 1
                        v128.load32_lane 2
                        v128.load32_lane 3
                        v128.store
                        local.get 7
                        i32.const 1
                        i32.add
                        local.set 7
                        local.get 4
                        i32.const 4
                        i32.add
                        local.set 4
                        local.get 15
                        i32.const 8
                        i32.add
                        local.set 15
                        local.get 0
                        i32.const 48
                        i32.add
                        local.set 0
                        local.get 1
                        i32.const 1
                        i32.add
                        local.tee 1
                        i32.const 8
                        i32.ne
                        br_if 0 (;@10;)
                      end
                      local.get 8
                      i32.const 320
                      i32.add
                      local.get 8
                      i32.const 720
                      i32.add
                      i32.const 384
                      memory.copy
                      local.get 8
                      local.get 30
                      f32.store offset=704
                      i32.const 0
                      local.set 1
                      local.get 13
                      i32.const 292
                      i32.mul
                      local.set 15
                      loop ;; label = @10
                        local.get 3
                        local.get 1
                        i32.const 2
                        i32.shl
                        local.tee 13
                        i32.add
                        i32.load
                        local.tee 0
                        local.get 15
                        i32.add
                        f32.load
                        local.set 31
                        local.get 0
                        local.get 19
                        i32.add
                        local.set 9
                        v128.const i32x4 0x00000000 0x00000000 0x00000000 0x00000000
                        local.set 28
                        i32.const -256
                        local.set 0
                        local.get 8
                        i32.const 320
                        i32.add
                        local.set 4
                        loop ;; label = @11
                          local.get 0
                          local.get 9
                          i32.add
                          local.tee 7
                          i32.const 268
                          i32.add
                          v128.load8x8_s align=1
                          local.get 4
                          v128.load
                          local.tee 29
                          i16x8.extend_high_i8x16_s
                          i16x8.mul
                          local.get 7
                          i32.const 260
                          i32.add
                          v128.load8x8_s align=1
                          local.get 29
                          i16x8.extend_low_i8x16_s
                          i16x8.mul
                          i16x8.add
                          local.get 7
                          i32.const 276
                          i32.add
                          v128.load8x8_s align=1
                          local.get 4
                          v128.load offset=16
                          local.tee 29
                          i16x8.extend_low_i8x16_s
                          i16x8.mul
                          i16x8.add
                          local.get 7
                          i32.const 284
                          i32.add
                          v128.load8x8_s align=1
                          local.get 29
                          i16x8.extend_high_i8x16_s
                          i16x8.mul
                          i16x8.add
                          local.get 4
                          v128.load offset=32
                          i32x4.dot_i16x8_s
                          local.get 28
                          i32x4.add
                          local.set 28
                          local.get 4
                          i32.const 48
                          i32.add
                          local.set 4
                          local.get 0
                          i32.const 32
                          i32.add
                          local.tee 0
                          br_if 0 (;@11;)
                        end
                        local.get 8
                        i32.const 16
                        i32.add
                        local.tee 7
                        local.get 13
                        i32.add
                        local.tee 0
                        local.get 30
                        local.get 31
                        f32.mul
                        local.get 28
                        i32x4.extract_lane 0
                        local.get 28
                        i32x4.extract_lane 1
                        i32.add
                        local.get 28
                        i32x4.extract_lane 2
                        i32.add
                        local.get 28
                        i32x4.extract_lane 3
                        i32.add
                        f32.convert_i32_s
                        f32.mul
                        local.get 0
                        f32.load
                        f32.add
                        f32.store
                        local.get 1
                        i32.const 1
                        i32.add
                        local.tee 1
                        local.get 23
                        i32.ne
                        br_if 0 (;@10;)
                      end
                      local.get 19
                      i32.const 292
                      i32.add
                      local.set 19
                      local.get 18
                      i32.const 110
                      i32.add
                      local.set 18
                      local.get 12
                      i32.const 110
                      i32.add
                      local.set 12
                      local.get 11
                      i32.const 110
                      i32.add
                      local.set 11
                      local.set 13
                      local.get 21
                      local.set 4
                      local.get 10
                      i32.const 110
                      i32.ge_u
                      br_if 0 (;@9;)
                    end
                    local.get 7
                    local.set 4
                    local.get 6
                    local.set 0
                    loop ;; label = @9
                      local.get 4
                      f32.load
                      local.tee 30
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 0
                      local.get 30
                      f32.store
                      local.get 0
                      local.get 25
                      i32.add
                      local.set 0
                      local.get 4
                      i32.const 4
                      i32.add
                      local.set 4
                      local.get 24
                      i32.const 4
                      i32.sub
                      local.tee 24
                      br_if 0 (;@9;)
                    end
                    local.get 6
                    local.get 26
                    i32.add
                    local.set 6
                    local.set 3
                    local.get 5
                    br_if 0 (;@8;)
                  end
                end
                local.get 8
                i32.const 1104
                i32.add
                global.set 0
                return
              end
              unreachable
            end
            local.get 8
            i32.const 12
            i32.add
            i32.const 2732388
            i32.const 2732472
            call $"core::panicking::assert_failed::<usize, usi...>"
            unreachable
          end
          local.get 8
          i32.const 8
          i32.add
          local.get 8
          i32.const 320
          i32.add
          i32.const 2732472
          call $"core::panicking::assert_failed::<usize, usi...>"
          unreachable
        end
        i32.const 2732488
        i32.const 56
        i32.const 2732472
        call $core::panicking::panic
        unreachable
      end
      i32.const 753840
      i32.const 50
      i32.const 753892
      call $core::panicking::panic
      unreachable
    end
    i32.const 753840
    i32.const 50
    i32.const 753892
    call $core::panicking::panic
    unreachable
  )
