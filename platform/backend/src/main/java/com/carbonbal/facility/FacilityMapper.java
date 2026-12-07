package com.carbonbal.facility;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface FacilityMapper extends BaseMapper<Facility> {
    @Select("select * from facility where org_id = #{orgId} and id = #{id} for update")
    Facility lockForUpdate(@Param("orgId") Long orgId, @Param("id") Long id);
}
