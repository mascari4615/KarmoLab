//! 사운드 휠 칸 계산
//!
//! - 0번 칸이 위, 시계 방향
//! - 가운데 `dead` 안은 칸 없음 (취소)

/// 커서가 가운데서 (dx, dy) 떨어졌을 때 n 칸 휠의 칸 번호. 화면 좌표 (아래가 +y)
pub fn cell(dx: f64, dy: f64, n: usize, dead: f64) -> Option<usize> {
    if n == 0 || (dx * dx + dy * dy).sqrt() < dead {
        return None;
    }
    // 위가 0도, 시계 방향으로 증가
    let deg = dx.atan2(-dy).to_degrees().rem_euclid(360.0);
    let step = 360.0 / n as f64;
    Some(((deg / step).round() as usize) % n)
}

#[cfg(test)]
mod tests {
    use super::cell;

    #[test]
    fn eight_cells_clockwise_from_top() {
        assert_eq!(cell(0.0, -100.0, 8, 30.0), Some(0));
        assert_eq!(cell(100.0, -100.0, 8, 30.0), Some(1));
        assert_eq!(cell(100.0, 0.0, 8, 30.0), Some(2));
        assert_eq!(cell(0.0, 100.0, 8, 30.0), Some(4));
        assert_eq!(cell(-100.0, 0.0, 8, 30.0), Some(6));
        assert_eq!(cell(-100.0, -100.0, 8, 30.0), Some(7));
    }

    #[test]
    fn center_is_cancel() {
        assert_eq!(cell(5.0, 5.0, 8, 30.0), None);
        assert_eq!(cell(100.0, 0.0, 0, 30.0), None);
    }

    #[test]
    fn fewer_cells_spread_wider() {
        assert_eq!(cell(100.0, 0.0, 4, 30.0), Some(1));
        // 3칸: 0 위, 1 오른쪽 아래 (120도), 2 왼쪽 아래 (240도)
        assert_eq!(cell(87.0, 50.0, 3, 30.0), Some(1));
        assert_eq!(cell(-87.0, 50.0, 3, 30.0), Some(2));
    }
}
