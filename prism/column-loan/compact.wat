  (func $prism_compact_xxs (;8412;) (type 13) (param i32 i32 i32 i32 i32 i32 i32 i32)
    (local i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 f32 f32 f32)
    global.get 0
    i32.const 832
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
              local.set 17
              i32.const 0
              local.set 4
              block ;; label = @6
                loop ;; label = @7
                  local.get 4
                  local.get 17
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
                i32.const 2732408
                i32.const 77
                i32.const 2732560
                call $core::panicking::panic
                unreachable
              end
              local.get 8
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
                    local.set 15
                    i32.const 66
                    local.set 9
                    i32.const 4
                    local.set 16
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
                      f32.load offset=2379564
                      local.tee 111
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
                      local.get 16
                      i32.add
                      local.set 14
                      local.get 0
                      local.get 4
                      i32.const 292
                      i32.mul
                      i32.add
                      f32.load
                      local.set 112
                      v128.const i32x4 0x00000000 0x00000000 0x00000000 0x00000000
                      local.set 86
                      i32.const 0
                      local.set 0
                      local.get 9
                      local.set 1
                      local.get 15
                      local.set 7
                      loop ;; label = @10
                        local.get 0
                        local.get 14
                        i32.add
                        local.tee 10
                        i32.const 8
                        i32.add
                        v128.load8x8_s align=1
                        local.get 1
                        local.get 2
                        i32.add
                        i32.load align=1
                        local.tee 11
                        i32.const 7
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757056
                        local.tee 13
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
                        i32.const 2658092
                        i32.add
                        local.get 4
                        i32.load8_u offset=4
                        i32.const 6
                        i32.shl
                        local.get 13
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        i32.const 2658092
                        i32.add
                        local.get 11
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757056
                        local.tee 13
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 4
                        i32.load8_u offset=3
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658092
                        i32.add
                        local.get 4
                        i32.load8_u offset=2
                        i32.const 6
                        i32.shl
                        local.get 13
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        v128.load32_zero offset=2658092
                        v128.load32_lane 1
                        local.tee 87
                        v128.load32_lane 2
                        v128.load32_lane 3
                        i16x8.extend_high_i8x16_s
                        i16x8.mul
                        local.get 10
                        v128.load8x8_s align=1
                        local.get 87
                        i16x8.extend_low_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 10
                        i32.const 16
                        i32.add
                        v128.load8x8_s align=1
                        local.get 11
                        i32.const 14
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757056
                        local.tee 13
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 4
                        i32.load8_u offset=7
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.const 2658092
                        i32.add
                        local.get 4
                        i32.load8_u offset=6
                        i32.const 6
                        i32.shl
                        local.get 13
                        i32.const 15
                        i32.and
                        i32.const 2
                        i32.shl
                        i32.or
                        v128.load32_zero offset=2658092
                        v128.load32_lane 1
                        local.tee 87
                        i16x8.extend_low_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 10
                        i32.const 24
                        i32.add
                        v128.load8x8_s align=1
                        local.get 11
                        i32.const 21
                        i32.shr_u
                        i32.const 127
                        i32.and
                        i32.load8_u offset=757056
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
                        i32.const 2658092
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
                        i32.const 2658092
                        i32.add
                        local.get 87
                        v128.load32_lane 2
                        v128.load32_lane 3
                        i16x8.extend_high_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 11
                        i32.const 27
                        i32.shr_u
                        i32.const 1
                        i32.or
                        i16x8.splat
                        i32x4.dot_i16x8_s
                        local.get 86
                        i32x4.add
                        local.set 86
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
                      local.get 111
                      local.get 112
                      f32.mul
                      local.get 86
                      i32x4.extract_lane 0
                      local.get 86
                      i32x4.extract_lane 1
                      i32.add
                      local.get 86
                      i32x4.extract_lane 2
                      i32.add
                      local.get 86
                      i32x4.extract_lane 3
                      i32.add
                      f32.convert_i32_s
                      f32.mul
                      local.get 110
                      f32.add
                      local.set 110
                      local.get 9
                      i32.const 98
                      i32.add
                      local.set 9
                      local.get 15
                      i32.const 98
                      i32.add
                      local.set 15
                      local.get 16
                      i32.const 292
                      i32.add
                      local.set 16
                      local.set 4
                      local.get 17
                      i32.const 98
                      i32.ge_u
                      br_if 0 (;@9;)
                    end
                    local.get 110
                    f32.const 0x1p-2 (;=0.25;)
                    f32.mul
                    local.tee 110
                    i32.reinterpret_f32
                    i32.const 2147483647
                    i32.and
                    i32.const 2139095039
                    i32.gt_u
                    br_if 2 (;@6;)
                    local.get 6
                    local.get 110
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
                  local.set 44
                  local.get 7
                  i32.const 304
                  i32.mul
                  local.set 45
                  loop ;; label = @8
                    i32.const 0
                    local.set 18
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
                    local.tee 42
                    i32.sub
                    local.set 5
                    local.get 3
                    local.get 42
                    i32.const 2
                    i32.shl
                    local.tee 43
                    i32.add
                    i32.const 0
                    local.set 16
                    local.get 2
                    local.set 7
                    local.get 17
                    local.set 0
                    loop ;; label = @9
                      local.get 7
                      i32.load8_u offset=1
                      i32.const 10
                      i32.shl
                      local.get 7
                      i32.load8_u
                      i32.const 2
                      i32.shl
                      i32.or
                      f32.load offset=2379564
                      local.tee 110
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 7
                      i32.load8_u offset=9
                      local.set 46
                      local.get 7
                      i32.load8_u offset=8
                      local.set 47
                      local.get 7
                      i32.load8_u offset=17
                      local.set 48
                      local.get 7
                      i32.load8_u offset=16
                      local.set 49
                      local.get 7
                      i32.load8_u offset=25
                      local.set 50
                      local.get 7
                      i32.load8_u offset=24
                      local.set 51
                      local.get 7
                      i32.load8_u offset=33
                      local.set 52
                      local.get 7
                      i32.load8_u offset=32
                      local.set 53
                      local.get 7
                      i32.load8_u offset=41
                      local.set 54
                      local.get 7
                      i32.load8_u offset=40
                      local.set 55
                      local.get 7
                      i32.load8_u offset=49
                      local.set 56
                      local.get 7
                      i32.load8_u offset=48
                      local.set 57
                      local.get 7
                      i32.load8_u offset=57
                      local.set 58
                      local.get 7
                      i32.load8_u offset=56
                      local.set 59
                      local.get 7
                      i32.load8_u offset=65
                      local.set 60
                      local.get 7
                      i32.load8_u offset=64
                      local.set 61
                      local.get 7
                      i32.load8_u offset=5
                      local.set 62
                      local.get 7
                      i32.load8_u offset=4
                      local.set 63
                      local.get 7
                      i32.load8_u offset=13
                      local.set 19
                      local.get 7
                      i32.load8_u offset=12
                      local.set 64
                      local.get 7
                      i32.load8_u offset=21
                      local.set 20
                      local.get 7
                      i32.load8_u offset=20
                      local.set 65
                      local.get 7
                      i32.load8_u offset=29
                      local.set 21
                      local.get 7
                      i32.load8_u offset=28
                      local.set 66
                      local.get 7
                      i32.load8_u offset=37
                      local.set 22
                      local.get 7
                      i32.load8_u offset=36
                      local.set 67
                      local.get 7
                      i32.load8_u offset=45
                      local.set 23
                      local.get 7
                      i32.load8_u offset=44
                      local.set 68
                      local.get 7
                      i32.load8_u offset=53
                      local.set 24
                      local.get 7
                      i32.load8_u offset=52
                      local.set 69
                      local.get 7
                      i32.load8_u offset=61
                      local.set 25
                      local.get 7
                      i32.load8_u offset=60
                      local.set 70
                      local.get 7
                      i32.load8_u offset=6
                      local.set 26
                      local.get 7
                      i32.load8_u offset=7
                      local.set 71
                      local.get 7
                      i32.load8_u offset=14
                      local.set 27
                      local.get 7
                      i32.load8_u offset=15
                      local.set 72
                      local.get 7
                      i32.load8_u offset=22
                      local.set 28
                      local.get 7
                      i32.load8_u offset=23
                      local.set 73
                      local.get 7
                      i32.load8_u offset=30
                      local.set 29
                      local.get 7
                      i32.load8_u offset=31
                      local.set 74
                      local.get 7
                      i32.load8_u offset=38
                      local.set 30
                      local.get 7
                      i32.load8_u offset=39
                      local.set 75
                      local.get 7
                      i32.load8_u offset=46
                      local.set 31
                      local.get 7
                      i32.load8_u offset=47
                      local.set 76
                      local.get 7
                      i32.load8_u offset=54
                      local.set 32
                      local.get 7
                      i32.load8_u offset=55
                      local.set 77
                      local.get 7
                      i32.load8_u offset=62
                      local.set 33
                      local.get 7
                      i32.load8_u offset=63
                      local.set 78
                      local.get 7
                      i32.load8_u offset=2
                      local.set 34
                      local.get 7
                      i32.load offset=66 align=1
                      local.set 1
                      local.get 7
                      i32.load8_u offset=3
                      local.set 79
                      local.get 7
                      i32.load8_u offset=10
                      local.set 35
                      local.get 7
                      i32.load offset=70 align=1
                      local.set 4
                      local.get 7
                      i32.load8_u offset=11
                      local.set 80
                      local.get 7
                      i32.load8_u offset=18
                      local.set 36
                      local.get 7
                      i32.load offset=74 align=1
                      local.set 9
                      local.get 7
                      i32.load8_u offset=19
                      local.set 81
                      local.get 7
                      i32.load8_u offset=26
                      local.set 37
                      local.get 7
                      i32.load offset=78 align=1
                      local.set 12
                      local.get 7
                      i32.load8_u offset=27
                      local.set 82
                      local.get 7
                      i32.load8_u offset=34
                      local.set 38
                      local.get 7
                      i32.load offset=82 align=1
                      local.set 11
                      local.get 7
                      i32.load8_u offset=35
                      local.set 83
                      local.get 7
                      i32.load8_u offset=42
                      local.set 39
                      local.get 7
                      i32.load offset=86 align=1
                      local.set 10
                      local.get 7
                      i32.load8_u offset=43
                      local.set 84
                      local.get 7
                      i32.load8_u offset=50
                      local.set 40
                      local.get 7
                      i32.load offset=90 align=1
                      local.set 14
                      local.get 7
                      i32.load8_u offset=51
                      local.set 85
                      local.get 8
                      local.get 7
                      i32.load offset=94 align=1
                      local.tee 13
                      i32.const 27
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 86
                      local.get 13
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 41
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 7
                      i32.load8_u offset=59
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 7
                      i32.load8_u offset=58
                      i32.const 6
                      i32.shl
                      local.get 41
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 94
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=768
                      local.get 8
                      local.get 14
                      i32.const 27
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 87
                      local.get 14
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 41
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 85
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 40
                      i32.const 6
                      i32.shl
                      local.get 41
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 95
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=704
                      local.get 8
                      local.get 10
                      i32.const 27
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 88
                      local.get 10
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 40
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 84
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 39
                      i32.const 6
                      i32.shl
                      local.get 40
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 96
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=640
                      local.get 8
                      local.get 11
                      i32.const 27
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 89
                      local.get 11
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 39
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 83
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 38
                      i32.const 6
                      i32.shl
                      local.get 39
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 97
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=576
                      local.get 8
                      local.get 12
                      i32.const 27
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 90
                      local.get 12
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 38
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 82
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 37
                      i32.const 6
                      i32.shl
                      local.get 38
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 98
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=512
                      local.get 8
                      local.get 9
                      i32.const 27
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 91
                      local.get 9
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 37
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 81
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 36
                      i32.const 6
                      i32.shl
                      local.get 37
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 99
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=448
                      local.get 8
                      local.get 4
                      i32.const 27
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 92
                      local.get 4
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 36
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 80
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 35
                      i32.const 6
                      i32.shl
                      local.get 36
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 100
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=384
                      local.get 8
                      local.get 1
                      i32.const 27
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 93
                      local.get 1
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 35
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 79
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 34
                      i32.const 6
                      i32.shl
                      local.get 35
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 101
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=320
                      local.get 8
                      local.get 86
                      local.get 13
                      i32.const 14
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 34
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 78
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 33
                      i32.const 6
                      i32.shl
                      local.get 34
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 102
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=800
                      local.get 8
                      local.get 87
                      local.get 14
                      i32.const 14
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 33
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 77
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 32
                      i32.const 6
                      i32.shl
                      local.get 33
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 103
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=736
                      local.get 8
                      local.get 88
                      local.get 10
                      i32.const 14
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 32
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 76
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 31
                      i32.const 6
                      i32.shl
                      local.get 32
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 104
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=672
                      local.get 8
                      local.get 89
                      local.get 11
                      i32.const 14
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 31
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 75
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 30
                      i32.const 6
                      i32.shl
                      local.get 31
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 105
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=608
                      local.get 8
                      local.get 90
                      local.get 12
                      i32.const 14
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 30
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 74
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 29
                      i32.const 6
                      i32.shl
                      local.get 30
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 106
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=544
                      local.get 8
                      local.get 91
                      local.get 9
                      i32.const 14
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 29
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 73
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 28
                      i32.const 6
                      i32.shl
                      local.get 29
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 107
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=480
                      local.get 8
                      local.get 92
                      local.get 4
                      i32.const 14
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 28
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 72
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 27
                      i32.const 6
                      i32.shl
                      local.get 28
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 108
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=416
                      local.get 8
                      local.get 93
                      local.get 1
                      i32.const 14
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 27
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 71
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 26
                      i32.const 6
                      i32.shl
                      local.get 27
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      v128.load32_zero offset=2658092
                      v128.load32_lane 1
                      local.tee 109
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=352
                      local.get 8
                      local.get 86
                      local.get 13
                      i32.const 7
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 26
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 25
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 70
                      i32.const 6
                      i32.shl
                      local.get 26
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 94
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=784
                      local.get 8
                      local.get 87
                      local.get 14
                      i32.const 7
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 25
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 24
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 69
                      i32.const 6
                      i32.shl
                      local.get 25
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 95
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=720
                      local.get 8
                      local.get 88
                      local.get 10
                      i32.const 7
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 24
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 23
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 68
                      i32.const 6
                      i32.shl
                      local.get 24
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 96
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=656
                      local.get 8
                      local.get 89
                      local.get 11
                      i32.const 7
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 23
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 22
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 67
                      i32.const 6
                      i32.shl
                      local.get 23
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 97
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=592
                      local.get 8
                      local.get 90
                      local.get 12
                      i32.const 7
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 22
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 21
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 66
                      i32.const 6
                      i32.shl
                      local.get 22
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 98
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=528
                      local.get 8
                      local.get 91
                      local.get 9
                      i32.const 7
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 21
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 20
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 65
                      i32.const 6
                      i32.shl
                      local.get 21
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 99
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=464
                      local.get 8
                      local.get 92
                      local.get 4
                      i32.const 7
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 20
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 19
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 64
                      i32.const 6
                      i32.shl
                      local.get 20
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 100
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=400
                      local.get 8
                      local.get 93
                      local.get 1
                      i32.const 7
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 19
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 62
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 63
                      i32.const 6
                      i32.shl
                      local.get 19
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 101
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=336
                      local.get 8
                      local.get 86
                      local.get 13
                      i32.const 21
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 13
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 60
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 61
                      i32.const 6
                      i32.shl
                      local.get 13
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 102
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=816
                      local.get 8
                      local.get 87
                      local.get 14
                      i32.const 21
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 14
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 58
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 59
                      i32.const 6
                      i32.shl
                      local.get 14
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 103
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=752
                      local.get 8
                      local.get 88
                      local.get 10
                      i32.const 21
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 10
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 56
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 57
                      i32.const 6
                      i32.shl
                      local.get 10
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 104
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=688
                      local.get 8
                      local.get 89
                      local.get 11
                      i32.const 21
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 11
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 54
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 55
                      i32.const 6
                      i32.shl
                      local.get 11
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 105
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=624
                      local.get 8
                      local.get 90
                      local.get 12
                      i32.const 21
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 12
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 52
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 53
                      i32.const 6
                      i32.shl
                      local.get 12
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 106
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=560
                      local.get 8
                      local.get 91
                      local.get 9
                      i32.const 21
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 9
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 50
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 51
                      i32.const 6
                      i32.shl
                      local.get 9
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 107
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=496
                      local.get 8
                      local.get 92
                      local.get 4
                      i32.const 21
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 4
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 48
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 49
                      i32.const 6
                      i32.shl
                      local.get 4
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 108
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=432
                      local.get 8
                      local.get 93
                      local.get 1
                      i32.const 21
                      i32.shr_u
                      i32.const 127
                      i32.and
                      i32.load8_u offset=757056
                      local.tee 1
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 46
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 47
                      i32.const 6
                      i32.shl
                      local.get 1
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2658092
                      i32.add
                      local.get 109
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=368
                      i32.const 0
                      local.set 1
                      local.get 16
                      i32.const 292
                      i32.mul
                      local.set 11
                      loop ;; label = @10
                        local.get 3
                        local.get 1
                        i32.const 2
                        i32.shl
                        local.tee 10
                        i32.add
                        i32.load
                        local.tee 4
                        local.get 11
                        i32.add
                        f32.load
                        local.set 111
                        local.get 4
                        local.get 18
                        i32.add
                        local.set 14
                        v128.const i32x4 0x00000000 0x00000000 0x00000000 0x00000000
                        local.set 86
                        local.get 8
                        i32.const 320
                        i32.add
                        local.set 4
                        i32.const 0
                        local.set 9
                        loop ;; label = @11
                          local.get 4
                          v128.load
                          local.get 9
                          local.get 14
                          i32.add
                          local.tee 12
                          i32.const 4
                          i32.add
                          v128.load8x8_s align=1
                          i32x4.dot_i16x8_s
                          local.get 86
                          i32x4.add
                          local.get 4
                          v128.load offset=16
                          local.get 12
                          i32.const 12
                          i32.add
                          v128.load8x8_s align=1
                          i32x4.dot_i16x8_s
                          i32x4.add
                          local.get 4
                          v128.load offset=32
                          local.get 12
                          i32.const 20
                          i32.add
                          v128.load8x8_s align=1
                          i32x4.dot_i16x8_s
                          i32x4.add
                          local.get 4
                          v128.load offset=48
                          local.get 12
                          i32.const 28
                          i32.add
                          v128.load8x8_s align=1
                          i32x4.dot_i16x8_s
                          i32x4.add
                          local.set 86
                          local.get 4
                          i32.const -64
                          i32.sub
                          local.set 4
                          local.get 9
                          i32.const 32
                          i32.add
                          local.tee 9
                          i32.const 256
                          i32.ne
                          br_if 0 (;@11;)
                        end
                        local.get 8
                        i32.const 16
                        i32.add
                        local.tee 9
                        local.get 10
                        i32.add
                        local.tee 4
                        local.get 110
                        local.get 111
                        f32.mul
                        local.get 86
                        i32x4.extract_lane 0
                        local.get 86
                        i32x4.extract_lane 1
                        i32.add
                        local.get 86
                        i32x4.extract_lane 2
                        i32.add
                        local.get 86
                        i32x4.extract_lane 3
                        i32.add
                        f32.convert_i32_s
                        f32.mul
                        local.get 4
                        f32.load
                        f32.add
                        f32.store
                        local.get 1
                        i32.const 1
                        i32.add
                        local.tee 1
                        local.get 42
                        i32.ne
                        br_if 0 (;@10;)
                      end
                      local.get 18
                      i32.const 292
                      i32.add
                      local.set 18
                      local.get 7
                      i32.const 98
                      i32.add
                      local.set 7
                      local.get 16
                      i32.const 1
                      i32.add
                      local.set 16
                      local.get 0
                      i32.const 98
                      i32.sub
                      local.tee 0
                      i32.const 98
                      i32.ge_u
                      br_if 0 (;@9;)
                    end
                    local.get 9
                    local.set 4
                    local.get 6
                    local.set 0
                    loop ;; label = @9
                      local.get 4
                      f32.load
                      f32.const 0x1p-2 (;=0.25;)
                      f32.mul
                      local.tee 110
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 0
                      local.get 110
                      f32.store
                      local.get 0
                      local.get 44
                      i32.add
                      local.set 0
                      local.get 4
                      i32.const 4
                      i32.add
                      local.set 4
                      local.get 43
                      i32.const 4
                      i32.sub
                      local.tee 43
                      br_if 0 (;@9;)
                    end
                    local.get 6
                    local.get 45
                    i32.add
                    local.set 6
                    local.set 3
                    local.get 5
                    br_if 0 (;@8;)
                  end
                end
                local.get 8
                i32.const 832
                i32.add
                global.set 0
                return
              end
              unreachable
            end
            local.get 8
            i32.const 12
            i32.add
            i32.const 2732404
            i32.const 2732560
            call $"core::panicking::assert_failed::<usize, usi...>"
            unreachable
          end
          local.get 8
          i32.const 8
          i32.add
          local.get 8
          i32.const 320
          i32.add
          i32.const 2732560
          call $"core::panicking::assert_failed::<usize, usi...>"
          unreachable
        end
        i32.const 2732504
        i32.const 56
        i32.const 2732560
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
    i32.const 753908
    call $core::panicking::panic
    unreachable
  )
  (func $prism_compact_s (;8413;) (type 13) (param i32 i32 i32 i32 i32 i32 i32 i32)
    (local i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 v128 f32 f32 f32)
    global.get 0
    i32.const 832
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
              local.set 19
              i32.const 0
              local.set 4
              block ;; label = @6
                loop ;; label = @7
                  local.get 4
                  local.get 19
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
                i32.const 2732408
                i32.const 77
                i32.const 2732488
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
              local.set 24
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
                    local.set 1
                    i32.const 74
                    local.set 5
                    i32.const 66
                    local.set 25
                    i32.const 4
                    local.set 14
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
                      f32.load offset=2379564
                      local.tee 122
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 0
                      i32.const 1
                      i32.add
                      local.get 24
                      i32.const 110
                      i32.sub
                      local.set 24
                      local.get 4
                      i32.const 110
                      i32.add
                      local.set 15
                      local.get 4
                      i32.const 106
                      i32.add
                      local.set 17
                      local.get 3
                      i32.load
                      local.tee 4
                      local.get 14
                      i32.add
                      local.set 18
                      local.get 4
                      local.get 0
                      i32.const 292
                      i32.mul
                      i32.add
                      f32.load
                      local.set 123
                      v128.const i32x4 0x00000000 0x00000000 0x00000000 0x00000000
                      local.set 97
                      i32.const 0
                      local.set 7
                      local.get 25
                      local.set 4
                      local.get 5
                      local.set 19
                      local.get 1
                      local.set 9
                      i32.const 0
                      local.set 0
                      loop ;; label = @10
                        local.get 7
                        local.get 18
                        i32.add
                        local.tee 16
                        i32.const 8
                        i32.add
                        v128.load8x8_s align=1
                        local.get 2
                        local.get 19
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
                        local.tee 11
                        i32.const 11
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 2
                        local.get 9
                        i32.add
                        local.tee 12
                        i32.load8_u offset=5
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674476
                        i32.add
                        local.get 10
                        i32.const 6
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.const 12
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 12
                        i32.load8_u offset=4
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674476
                        i32.add
                        local.get 10
                        i32.const 2
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.const 13
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 12
                        i32.load8_u offset=3
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674476
                        i32.add
                        local.get 11
                        i32.const 1
                        i32.and
                        i32.const 14
                        i32.shl
                        local.get 12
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
                        i32.const 2674476
                        i32.add
                        v128.load32_zero
                        v128.load32_lane 1
                        local.tee 98
                        v128.load32_lane 2
                        v128.load32_lane 3
                        i16x8.extend_high_i8x16_s
                        i16x8.mul
                        local.get 16
                        v128.load8x8_s align=1
                        local.get 98
                        i16x8.extend_low_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 16
                        i32.const 16
                        i32.add
                        v128.load8x8_s align=1
                        local.get 10
                        i32.const 18
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.const 9
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 12
                        i32.load8_u offset=7
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674476
                        i32.add
                        local.get 10
                        i32.const 14
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.const 10
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 12
                        i32.load8_u offset=6
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674476
                        i32.add
                        v128.load32_zero
                        v128.load32_lane 1
                        local.tee 98
                        i16x8.extend_low_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 16
                        i32.const 24
                        i32.add
                        v128.load8x8_s align=1
                        local.get 10
                        i32.const 26
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.const 7
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 12
                        i32.load8_u offset=9
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674476
                        i32.add
                        local.get 10
                        i32.const 22
                        i32.shr_u
                        i32.const 60
                        i32.and
                        local.get 11
                        i32.const 8
                        i32.shl
                        i32.const 16384
                        i32.and
                        local.get 12
                        i32.load8_u offset=8
                        i32.const 6
                        i32.shl
                        i32.or
                        i32.or
                        i32.const 2674476
                        i32.add
                        local.get 98
                        v128.load32_lane 2
                        v128.load32_lane 3
                        i16x8.extend_high_i8x16_s
                        i16x8.mul
                        i16x8.add
                        local.get 17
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
                        local.get 97
                        i32x4.add
                        local.set 97
                        local.get 4
                        i32.const 1
                        i32.add
                        local.set 4
                        local.get 19
                        i32.const 4
                        i32.add
                        local.set 19
                        local.get 9
                        i32.const 8
                        i32.add
                        local.set 9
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
                      local.get 122
                      local.get 123
                      f32.mul
                      local.get 97
                      i32x4.extract_lane 0
                      local.get 97
                      i32x4.extract_lane 1
                      i32.add
                      local.get 97
                      i32x4.extract_lane 2
                      i32.add
                      local.get 97
                      i32x4.extract_lane 3
                      i32.add
                      f32.convert_i32_s
                      f32.mul
                      local.get 121
                      f32.add
                      local.set 121
                      local.get 25
                      i32.const 110
                      i32.add
                      local.set 25
                      local.get 5
                      i32.const 110
                      i32.add
                      local.set 5
                      local.get 1
                      i32.const 110
                      i32.add
                      local.set 1
                      local.get 14
                      i32.const 292
                      i32.add
                      local.set 14
                      local.set 0
                      local.get 15
                      local.set 4
                      local.get 24
                      i32.const 110
                      i32.ge_u
                      br_if 0 (;@9;)
                    end
                    local.get 121
                    i32.reinterpret_f32
                    i32.const 2147483647
                    i32.and
                    i32.const 2139095039
                    i32.gt_u
                    br_if 2 (;@6;)
                    local.get 6
                    local.get 121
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
                  local.set 32
                  local.get 7
                  i32.const 304
                  i32.mul
                  local.set 33
                  loop ;; label = @8
                    i32.const 0
                    local.set 19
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
                    local.tee 27
                    i32.sub
                    local.set 5
                    local.get 3
                    local.get 27
                    i32.const 2
                    i32.shl
                    local.tee 28
                    i32.add
                    i32.const 0
                    local.set 26
                    local.get 2
                    local.set 7
                    local.get 24
                    local.set 0
                    loop ;; label = @9
                      local.get 7
                      i32.load8_u offset=1
                      i32.const 10
                      i32.shl
                      local.get 7
                      i32.load8_u
                      i32.const 2
                      i32.shl
                      i32.or
                      f32.load offset=2379564
                      local.tee 121
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 7
                      i32.load8_u offset=5
                      local.set 34
                      local.get 7
                      i32.load8_u offset=4
                      local.set 35
                      local.get 7
                      i32.load8_u offset=9
                      local.set 36
                      local.get 7
                      i32.load8_u offset=8
                      local.set 37
                      local.get 7
                      i32.load8_u offset=13
                      local.set 38
                      local.get 7
                      i32.load8_u offset=12
                      local.set 39
                      local.get 7
                      i32.load8_u offset=17
                      local.set 40
                      local.get 7
                      i32.load8_u offset=16
                      local.set 41
                      local.get 7
                      i32.load8_u offset=21
                      local.set 42
                      local.get 7
                      i32.load8_u offset=20
                      local.set 43
                      local.get 7
                      i32.load8_u offset=25
                      local.set 44
                      local.get 7
                      i32.load8_u offset=24
                      local.set 45
                      local.get 7
                      i32.load8_u offset=29
                      local.set 46
                      local.get 7
                      i32.load8_u offset=28
                      local.set 47
                      local.get 7
                      i32.load8_u offset=33
                      local.set 48
                      local.get 7
                      i32.load8_u offset=32
                      local.set 49
                      local.get 7
                      i32.load8_u offset=37
                      local.set 50
                      local.get 7
                      i32.load8_u offset=36
                      local.set 51
                      local.get 7
                      i32.load8_u offset=41
                      local.set 52
                      local.get 7
                      i32.load8_u offset=40
                      local.set 53
                      local.get 7
                      i32.load8_u offset=45
                      local.set 54
                      local.get 7
                      i32.load8_u offset=44
                      local.set 55
                      local.get 7
                      i32.load8_u offset=49
                      local.set 56
                      local.get 7
                      i32.load8_u offset=48
                      local.set 57
                      local.get 7
                      i32.load8_u offset=53
                      local.set 58
                      local.get 7
                      i32.load8_u offset=52
                      local.set 59
                      local.get 7
                      i32.load8_u offset=57
                      local.set 60
                      local.get 7
                      i32.load8_u offset=56
                      local.set 61
                      local.get 7
                      i32.load8_u offset=61
                      local.set 62
                      local.get 7
                      i32.load8_u offset=60
                      local.set 63
                      local.get 7
                      i32.load8_u offset=65
                      local.set 64
                      local.get 7
                      i32.load8_u offset=64
                      local.set 65
                      local.get 7
                      i32.load8_u offset=2
                      local.set 66
                      local.get 7
                      i32.load8_u offset=3
                      local.set 67
                      local.get 7
                      i32.load8_u offset=6
                      local.set 68
                      local.get 7
                      i32.load offset=74 align=1
                      local.set 1
                      local.get 7
                      i32.load8_u offset=66
                      local.set 4
                      local.get 7
                      i32.load8_u offset=7
                      local.set 69
                      local.get 7
                      i32.load8_u offset=10
                      local.set 70
                      local.get 7
                      i32.load8_u offset=11
                      local.set 71
                      local.get 7
                      i32.load8_u offset=106
                      local.set 29
                      local.get 7
                      i32.load8_u offset=14
                      local.set 72
                      local.get 7
                      i32.load offset=78 align=1
                      local.set 9
                      local.get 7
                      i32.load8_u offset=67
                      local.set 13
                      local.get 7
                      i32.load8_u offset=15
                      local.set 73
                      local.get 7
                      i32.load8_u offset=18
                      local.set 74
                      local.get 7
                      i32.load8_u offset=19
                      local.set 75
                      local.get 7
                      i32.load8_u offset=22
                      local.set 76
                      local.get 7
                      i32.load offset=82 align=1
                      local.set 15
                      local.get 7
                      i32.load8_u offset=68
                      local.set 10
                      local.get 7
                      i32.load8_u offset=23
                      local.set 77
                      local.get 7
                      i32.load8_u offset=26
                      local.set 78
                      local.get 7
                      i32.load8_u offset=27
                      local.set 79
                      local.get 7
                      i32.load8_u offset=107
                      local.set 30
                      local.get 7
                      i32.load8_u offset=30
                      local.set 80
                      local.get 7
                      i32.load offset=86 align=1
                      local.set 11
                      local.get 7
                      i32.load8_u offset=69
                      local.set 12
                      local.get 7
                      i32.load8_u offset=31
                      local.set 81
                      local.get 7
                      i32.load8_u offset=34
                      local.set 82
                      local.get 7
                      i32.load8_u offset=35
                      local.set 83
                      local.get 7
                      i32.load8_u offset=38
                      local.set 84
                      local.get 7
                      i32.load offset=90 align=1
                      local.set 14
                      local.get 7
                      i32.load8_u offset=70
                      local.set 16
                      local.get 7
                      i32.load8_u offset=39
                      local.set 85
                      local.get 7
                      i32.load8_u offset=42
                      local.set 86
                      local.get 7
                      i32.load8_u offset=43
                      local.set 87
                      local.get 7
                      i32.load8_u offset=108
                      local.set 31
                      local.get 7
                      i32.load8_u offset=46
                      local.set 88
                      local.get 7
                      i32.load offset=94 align=1
                      local.set 17
                      local.get 7
                      i32.load8_u offset=71
                      local.set 18
                      local.get 7
                      i32.load8_u offset=47
                      local.set 89
                      local.get 7
                      i32.load8_u offset=50
                      local.set 90
                      local.get 7
                      i32.load8_u offset=51
                      local.set 91
                      local.get 7
                      i32.load8_u offset=54
                      local.set 92
                      local.get 7
                      i32.load offset=98 align=1
                      local.set 20
                      local.get 7
                      i32.load8_u offset=72
                      local.set 21
                      local.get 7
                      i32.load8_u offset=55
                      local.set 93
                      local.get 7
                      i32.load8_u offset=58
                      local.set 94
                      local.get 7
                      i32.load8_u offset=59
                      local.set 95
                      local.get 8
                      local.get 7
                      i32.load8_u offset=109
                      local.tee 96
                      i32.const 3
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 97
                      local.get 7
                      i32.load offset=102 align=1
                      local.tee 22
                      i32.const 18
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 7
                      i32.load8_u offset=73
                      local.tee 23
                      i32.const 9
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 7
                      i32.load8_u offset=63
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 22
                      i32.const 14
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 23
                      i32.const 10
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 7
                      i32.load8_u offset=62
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 105
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=800
                      local.get 8
                      local.get 97
                      local.get 22
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 23
                      i32.const 13
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 95
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 23
                      i32.const 1
                      i32.and
                      i32.const 14
                      i32.shl
                      local.get 94
                      i32.const 6
                      i32.shl
                      i32.or
                      local.get 22
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 106
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=768
                      local.get 8
                      local.get 96
                      i32.const 1
                      i32.shl
                      i32.const 30
                      i32.and
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 98
                      local.get 20
                      i32.const 18
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 21
                      i32.const 9
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 93
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 20
                      i32.const 14
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 21
                      i32.const 10
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 92
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 107
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=736
                      local.get 8
                      local.get 98
                      local.get 20
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 21
                      i32.const 13
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 91
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 21
                      i32.const 1
                      i32.and
                      i32.const 14
                      i32.shl
                      local.get 90
                      i32.const 6
                      i32.shl
                      i32.or
                      local.get 20
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 108
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=704
                      local.get 8
                      local.get 31
                      i32.const 3
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 99
                      local.get 17
                      i32.const 18
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 18
                      i32.const 9
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 89
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 17
                      i32.const 14
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 18
                      i32.const 10
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 88
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 109
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=672
                      local.get 8
                      local.get 99
                      local.get 17
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 18
                      i32.const 13
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 87
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 18
                      i32.const 1
                      i32.and
                      i32.const 14
                      i32.shl
                      local.get 86
                      i32.const 6
                      i32.shl
                      i32.or
                      local.get 17
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 110
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=640
                      local.get 8
                      local.get 31
                      i32.const 1
                      i32.shl
                      i32.const 30
                      i32.and
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 100
                      local.get 14
                      i32.const 18
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 16
                      i32.const 9
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 85
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 14
                      i32.const 14
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 16
                      i32.const 10
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 84
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 111
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=608
                      local.get 8
                      local.get 100
                      local.get 14
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 16
                      i32.const 13
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 83
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 16
                      i32.const 1
                      i32.and
                      i32.const 14
                      i32.shl
                      local.get 82
                      i32.const 6
                      i32.shl
                      i32.or
                      local.get 14
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 112
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=576
                      local.get 8
                      local.get 30
                      i32.const 3
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 101
                      local.get 11
                      i32.const 18
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 12
                      i32.const 9
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 81
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 11
                      i32.const 14
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 12
                      i32.const 10
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 80
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 113
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=544
                      local.get 8
                      local.get 101
                      local.get 11
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 12
                      i32.const 13
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 79
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 12
                      i32.const 1
                      i32.and
                      i32.const 14
                      i32.shl
                      local.get 78
                      i32.const 6
                      i32.shl
                      i32.or
                      local.get 11
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 114
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=512
                      local.get 8
                      local.get 30
                      i32.const 1
                      i32.shl
                      i32.const 30
                      i32.and
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 102
                      local.get 15
                      i32.const 18
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 10
                      i32.const 9
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 77
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 15
                      i32.const 14
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 10
                      i32.const 10
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 76
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 115
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=480
                      local.get 8
                      local.get 102
                      local.get 15
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 10
                      i32.const 13
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 75
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 10
                      i32.const 1
                      i32.and
                      i32.const 14
                      i32.shl
                      local.get 74
                      i32.const 6
                      i32.shl
                      i32.or
                      local.get 15
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 116
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=448
                      local.get 8
                      local.get 29
                      i32.const 3
                      i32.shr_u
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 103
                      local.get 9
                      i32.const 18
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 13
                      i32.const 9
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 73
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 9
                      i32.const 14
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 13
                      i32.const 10
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 72
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 117
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=416
                      local.get 8
                      local.get 103
                      local.get 9
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 13
                      i32.const 13
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 71
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 13
                      i32.const 1
                      i32.and
                      i32.const 14
                      i32.shl
                      local.get 70
                      i32.const 6
                      i32.shl
                      i32.or
                      local.get 9
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 118
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=384
                      local.get 8
                      local.get 29
                      i32.const 1
                      i32.shl
                      i32.const 30
                      i32.and
                      i32.const 1
                      i32.or
                      i16x8.splat
                      local.tee 104
                      local.get 1
                      i32.const 18
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 4
                      i32.const 9
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 69
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 1
                      i32.const 14
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 4
                      i32.const 10
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 68
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 119
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=352
                      local.get 8
                      local.get 104
                      local.get 1
                      i32.const 2
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 4
                      i32.const 13
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 67
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 4
                      i32.const 1
                      i32.and
                      i32.const 14
                      i32.shl
                      local.get 66
                      i32.const 6
                      i32.shl
                      i32.or
                      local.get 1
                      i32.const 15
                      i32.and
                      i32.const 2
                      i32.shl
                      i32.or
                      i32.const 2674476
                      i32.add
                      v128.load32_zero
                      v128.load32_lane 1
                      local.tee 120
                      i16x8.extend_low_i8x16_s
                      i16x8.mul
                      v128.store offset=320
                      local.get 8
                      local.get 97
                      local.get 22
                      i32.const 26
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 23
                      i32.const 7
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 64
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 22
                      i32.const 22
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 23
                      i32.const 8
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 65
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 105
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=816
                      local.get 8
                      local.get 97
                      local.get 22
                      i32.const 10
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 23
                      i32.const 11
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 62
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 22
                      i32.const 6
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 23
                      i32.const 12
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 63
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 106
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=784
                      local.get 8
                      local.get 98
                      local.get 20
                      i32.const 26
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 21
                      i32.const 7
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 60
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 20
                      i32.const 22
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 21
                      i32.const 8
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 61
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 107
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=752
                      local.get 8
                      local.get 98
                      local.get 20
                      i32.const 10
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 21
                      i32.const 11
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 58
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 20
                      i32.const 6
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 21
                      i32.const 12
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 59
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 108
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=720
                      local.get 8
                      local.get 99
                      local.get 17
                      i32.const 26
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 18
                      i32.const 7
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 56
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 17
                      i32.const 22
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 18
                      i32.const 8
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 57
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 109
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=688
                      local.get 8
                      local.get 99
                      local.get 17
                      i32.const 10
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 18
                      i32.const 11
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 54
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 17
                      i32.const 6
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 18
                      i32.const 12
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 55
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 110
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=656
                      local.get 8
                      local.get 100
                      local.get 14
                      i32.const 26
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 16
                      i32.const 7
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 52
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 14
                      i32.const 22
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 16
                      i32.const 8
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 53
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 111
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=624
                      local.get 8
                      local.get 100
                      local.get 14
                      i32.const 10
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 16
                      i32.const 11
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 50
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 14
                      i32.const 6
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 16
                      i32.const 12
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 51
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 112
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=592
                      local.get 8
                      local.get 101
                      local.get 11
                      i32.const 26
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 12
                      i32.const 7
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 48
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 11
                      i32.const 22
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 12
                      i32.const 8
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 49
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 113
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=560
                      local.get 8
                      local.get 101
                      local.get 11
                      i32.const 10
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 12
                      i32.const 11
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 46
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 11
                      i32.const 6
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 12
                      i32.const 12
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 47
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 114
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=528
                      local.get 8
                      local.get 102
                      local.get 15
                      i32.const 26
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 10
                      i32.const 7
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 44
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 15
                      i32.const 22
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 10
                      i32.const 8
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 45
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 115
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=496
                      local.get 8
                      local.get 102
                      local.get 15
                      i32.const 10
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 10
                      i32.const 11
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 42
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 15
                      i32.const 6
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 10
                      i32.const 12
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 43
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 116
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=464
                      local.get 8
                      local.get 103
                      local.get 9
                      i32.const 26
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 13
                      i32.const 7
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 40
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 9
                      i32.const 22
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 13
                      i32.const 8
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 41
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 117
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=432
                      local.get 8
                      local.get 103
                      local.get 9
                      i32.const 10
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 13
                      i32.const 11
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 38
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 9
                      i32.const 6
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 13
                      i32.const 12
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 39
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 118
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=400
                      local.get 8
                      local.get 104
                      local.get 1
                      i32.const 26
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 4
                      i32.const 7
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 36
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 1
                      i32.const 22
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 4
                      i32.const 8
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 37
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 119
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=368
                      local.get 8
                      local.get 104
                      local.get 1
                      i32.const 10
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 4
                      i32.const 11
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 34
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 1
                      i32.const 6
                      i32.shr_u
                      i32.const 60
                      i32.and
                      local.get 4
                      i32.const 12
                      i32.shl
                      i32.const 16384
                      i32.and
                      local.get 35
                      i32.const 6
                      i32.shl
                      i32.or
                      i32.or
                      i32.const 2674476
                      i32.add
                      local.get 120
                      v128.load32_lane 2
                      v128.load32_lane 3
                      i16x8.extend_high_i8x16_s
                      i16x8.mul
                      v128.store offset=336
                      i32.const 0
                      local.set 1
                      local.get 26
                      i32.const 292
                      i32.mul
                      local.set 15
                      loop ;; label = @10
                        local.get 3
                        local.get 1
                        i32.const 2
                        i32.shl
                        local.tee 10
                        i32.add
                        i32.load
                        local.tee 4
                        local.get 15
                        i32.add
                        f32.load
                        local.set 122
                        local.get 4
                        local.get 19
                        i32.add
                        local.set 11
                        v128.const i32x4 0x00000000 0x00000000 0x00000000 0x00000000
                        local.set 97
                        local.get 8
                        i32.const 320
                        i32.add
                        local.set 4
                        i32.const 0
                        local.set 9
                        loop ;; label = @11
                          local.get 4
                          v128.load
                          local.get 9
                          local.get 11
                          i32.add
                          local.tee 13
                          i32.const 4
                          i32.add
                          v128.load8x8_s align=1
                          i32x4.dot_i16x8_s
                          local.get 97
                          i32x4.add
                          local.get 4
                          v128.load offset=16
                          local.get 13
                          i32.const 12
                          i32.add
                          v128.load8x8_s align=1
                          i32x4.dot_i16x8_s
                          i32x4.add
                          local.get 4
                          v128.load offset=32
                          local.get 13
                          i32.const 20
                          i32.add
                          v128.load8x8_s align=1
                          i32x4.dot_i16x8_s
                          i32x4.add
                          local.get 4
                          v128.load offset=48
                          local.get 13
                          i32.const 28
                          i32.add
                          v128.load8x8_s align=1
                          i32x4.dot_i16x8_s
                          i32x4.add
                          local.set 97
                          local.get 4
                          i32.const -64
                          i32.sub
                          local.set 4
                          local.get 9
                          i32.const 32
                          i32.add
                          local.tee 9
                          i32.const 256
                          i32.ne
                          br_if 0 (;@11;)
                        end
                        local.get 8
                        i32.const 16
                        i32.add
                        local.tee 9
                        local.get 10
                        i32.add
                        local.tee 4
                        local.get 121
                        local.get 122
                        f32.mul
                        local.get 97
                        i32x4.extract_lane 0
                        local.get 97
                        i32x4.extract_lane 1
                        i32.add
                        local.get 97
                        i32x4.extract_lane 2
                        i32.add
                        local.get 97
                        i32x4.extract_lane 3
                        i32.add
                        f32.convert_i32_s
                        f32.mul
                        local.get 4
                        f32.load
                        f32.add
                        f32.store
                        local.get 1
                        i32.const 1
                        i32.add
                        local.tee 1
                        local.get 27
                        i32.ne
                        br_if 0 (;@10;)
                      end
                      local.get 19
                      i32.const 292
                      i32.add
                      local.set 19
                      local.get 7
                      i32.const 110
                      i32.add
                      local.set 7
                      local.get 26
                      i32.const 1
                      i32.add
                      local.set 26
                      local.get 0
                      i32.const 110
                      i32.sub
                      local.tee 0
                      i32.const 110
                      i32.ge_u
                      br_if 0 (;@9;)
                    end
                    local.get 9
                    local.set 4
                    local.get 6
                    local.set 0
                    loop ;; label = @9
                      local.get 4
                      f32.load
                      local.tee 121
                      i32.reinterpret_f32
                      i32.const 2147483647
                      i32.and
                      i32.const 2139095039
                      i32.gt_u
                      br_if 3 (;@6;)
                      local.get 0
                      local.get 121
                      f32.store
                      local.get 0
                      local.get 32
                      i32.add
                      local.set 0
                      local.get 4
                      i32.const 4
                      i32.add
                      local.set 4
                      local.get 28
                      i32.const 4
                      i32.sub
                      local.tee 28
                      br_if 0 (;@9;)
                    end
                    local.get 6
                    local.get 33
                    i32.add
                    local.set 6
                    local.set 3
                    local.get 5
                    br_if 0 (;@8;)
                  end
                end
                local.get 8
                i32.const 832
                i32.add
                global.set 0
                return
              end
              unreachable
            end
            local.get 8
            i32.const 12
            i32.add
            i32.const 2732404
            i32.const 2732488
            call $"core::panicking::assert_failed::<usize, usi...>"
            unreachable
          end
          local.get 8
          i32.const 8
          i32.add
          local.get 8
          i32.const 320
          i32.add
          i32.const 2732488
          call $"core::panicking::assert_failed::<usize, usi...>"
          unreachable
        end
        i32.const 2732504
        i32.const 56
        i32.const 2732488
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
    i32.const 753908
    call $core::panicking::panic
    unreachable
  )
