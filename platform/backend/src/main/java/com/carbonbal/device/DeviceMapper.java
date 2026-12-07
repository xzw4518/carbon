package com.carbonbal.device;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface DeviceMapper extends BaseMapper<Device> {
    @Select("select * from device where org_id = #{orgId} and id = #{id} for update")
    Device lockForUpdate(@Param("orgId") Long orgId, @Param("id") Long id);
}
